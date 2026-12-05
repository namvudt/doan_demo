"""Visual inspection runtime for OWLViz-style fine-grained VQA, preserving LangGraph topology."""

from __future__ import annotations

import json
from typing import Literal

from PIL import Image
from pydantic import BaseModel, Field

from core.benchmark_answers import normalize_owlviz_answer
from core.visual_tools import (
    box_area_fraction,
    compute_arithmetic,
    count_points_by_class,
    crop_normalized_box,
    deduplicate_points,
    draw_numbered_grid,
    draw_numbered_points,
    order_points_along_axis,
    split_side_by_side,
)
from utils.llm_clients import safe_extract_json

Strategy = Literal[
    "zoom_read",
    "dense_count",
    "ordinal_grid",
    "ocr_then_web_lookup",
    "side_by_side_diff",
    "attribute_verify",
]


class InspectionPlanOutput(BaseModel):
    strategy: Strategy
    needs_web_search: bool = False
    target_description: str = ""
    target_box: list[float] | None = Field(
        default=None, description="Optional [x1, y1, x2, y2] in 0..1000"
    )
    grid_rows: int | None = None
    grid_cols: int | None = None
    arithmetic_op: Literal["sum", "diff", "product", "avg"] | None = None
    format_requirement: str = ""


class PointItem(BaseModel):
    x: float
    y: float
    cls: str = "item"
    target: bool = True


class PointDetectionOutput(BaseModel):
    points: list[PointItem] = Field(default_factory=list)
    direction: Literal["auto", "left_to_right", "right_to_left", "top_to_bottom", "bottom_to_top"] = "auto"
    direct_answer: str = ""
    brief_note: str = ""


class VisualInspectOutput(BaseModel):
    preliminary_answer: str = ""
    target_box: list[float] | None = Field(
        default=None, description="Tight [x1, y1, x2, y2] in 0..1000 around the key evidence"
    )
    extracted_text: list[str] = Field(default_factory=list)
    extracted_numbers: list[str] = Field(default_factory=list)
    search_queries: list[str] = Field(default_factory=list)
    brief_note: str = ""


class ZoomVerifyOutput(BaseModel):
    verified_answer: str = ""
    extracted_text: list[str] = Field(default_factory=list)
    extracted_numbers: list[str] = Field(default_factory=list)
    brief_note: str = ""


class VisualJudgeOutput(BaseModel):
    verified: bool = True
    final_answer: str
    correction_note: str = ""


COORDINATOR_VI_SYSTEM = """You are the Coordinator Agent for a fine-grained Visual Inspection VQA system.
Analyze the image and English question, then return JSON choosing the best inspection strategy:
- zoom_read: reading small text, numbers, signs, packaging labels, logos, posters, or small details.
- dense_count: counting objects or counting multiple object categories in the image.
- ordinal_grid: numbered grid/window sections (provide grid_rows and grid_cols if specified, e.g. 3x4 for 12 sections) OR finding ordinal positions in a queue/line (e.g., 6th, 18th).
- ocr_then_web_lookup: the question asks for EXTERNAL facts not printed in the image (real-estate listing price, property/county tax, zoning code, HOA rules, school district, camera/EXIF/photographer/upload date, article context, population, etc.) that require reading clues from the image and then searching the web. Set needs_web_search=true.
- side_by_side_diff: comparing left vs right halves of an image (edited vs original, differences).
- attribute_verify: general yes/no, multiple-choice, color/attribute, or arithmetic on numbers shown in the image (set arithmetic_op if sum/diff/product/avg is requested).

If the target is localized in a specific part of the image, provide target_box=[x1, y1, x2, y2] in 0..1000 coordinates.
Keep all strings very concise. Do NOT write lengthy explanations."""


class VisualInspectionRuntime:
    """Per-run stateful helper plugging into LangGraph's existing 5 expert/review nodes."""

    def __init__(self, llm):
        self.llm = llm
        self.verification_image: Image.Image | None = None
        self.verification_label: str = "original"
        self.python_facts: dict = {}
        self.extracted_clues: list[str] = []
        self.search_queries: list[str] = []

    def coordinate(self, image: Image.Image, query: str) -> tuple[dict, dict]:
        raw, meta = self.llm.call_llm(
            prompt=f"Question: {query}\nClassify strategy and locate target region if applicable.",
            system_instruction=COORDINATOR_VI_SYSTEM,
            image=image,
            temperature=0.0,
            json_output=True,
            agent_role="coordinator",
            response_schema=InspectionPlanOutput,
        )
        parsed = InspectionPlanOutput.model_validate(safe_extract_json(raw))
        # Deterministic safeguard: ensure obvious external-lookup queries enable web search
        ql = query.lower()
        needs_web = parsed.needs_web_search or parsed.strategy == "ocr_then_web_lookup"
        if not needs_web and any(
            k in ql
            for k in (
                "listing price",
                "property tax",
                "county tax",
                "zoning code",
                "hoa",
                "school district",
                "what kind of camera",
                "focal length",
                "aperture",
                "shutter speed",
                "credited for this photo",
                "described in the",
                "approved stories",
            )
        ):
            needs_web = True
        selected_agents = ["visual_agent"]
        if needs_web:
            selected_agents.append("knowledge_agent")
        plan = {
            "query_intent": parsed.target_description or parsed.strategy,
            "identified_monument": "",
            "task_categories": [parsed.strategy],
            "selected_agents": selected_agents,
            "plan_reasoning": f"strategy={parsed.strategy}, web={needs_web}",
            "focus_directives": {
                "visual_focus": parsed.target_description or query,
                "knowledge_focus": query if needs_web else "",
                "generation_focus": "",
            },
            "visual_inspection": parsed.model_dump(),
        }
        return plan, meta

    def visual(self, image: Image.Image, query: str, plan: dict) -> tuple[str, dict]:
        vi = plan.get("visual_inspection") or {}
        strategy = vi.get("strategy") or "attribute_verify"
        target_box = vi.get("target_box")
        arith_op = vi.get("arithmetic_op")
        meta_combined: dict = {"strategy": strategy}

        # 1. Dense counting -> compact point coordinates + Python NMS & count
        if strategy == "dense_count":
            prompt = (
                f"Question: {query}\n"
                "Detect every relevant object instance as a compact point {x, y, cls} in 0..1000 coordinates "
                "(origin top-left). Use short class names matching the question. "
                "Do NOT write long prose. Also provide direct_answer."
            )
            raw, meta = self.llm.call_llm(
                prompt=prompt,
                system_instruction="You are a precise visual object counter. Return compact JSON points in 0..1000 coordinates.",
                image=image,
                temperature=0.0,
                json_output=True,
                agent_role="visual",
                response_schema=PointDetectionOutput,
            )
            parsed = PointDetectionOutput.model_validate(safe_extract_json(raw))
            deduped = deduplicate_points([p.model_dump() for p in parsed.points], radius=16.0)
            counts = count_points_by_class(deduped)
            self.python_facts = {
                "python_total_points": len(deduped),
                "python_counts_by_class": counts,
                "model_direct_answer": parsed.direct_answer,
            }
            if deduped:
                self.verification_image = draw_numbered_points(image, deduped)
                self.verification_label = f"numbered_points({len(deduped)})"
            meta_combined.update(meta, **self.python_facts)
            findings = json.dumps(
                {
                    "strategy": strategy,
                    "python_total_points": len(deduped),
                    "python_counts_by_class": counts,
                    "model_direct_answer": parsed.direct_answer,
                    "brief_note": parsed.brief_note,
                },
                ensure_ascii=False,
            )
            return findings, meta_combined

        # 2. Ordinal / Grid -> numbered grid overlay OR ordered queue points
        if strategy == "ordinal_grid":
            rows = vi.get("grid_rows")
            cols = vi.get("grid_cols")
            if rows and cols:
                grid_img = draw_numbered_grid(image, rows, cols, start=1)
                self.verification_image = grid_img
                self.verification_label = f"numbered_grid({rows}x{cols})"
                raw, meta = self.llm.call_llm(
                    prompt=(
                        f"Question: {query}\n"
                        f"A red {rows}x{cols} grid numbered 1..{rows * cols} (top-to-bottom, left-to-right) "
                        "has been overlaid on the image. Identify the exact section number(s) answering the question."
                    ),
                    system_instruction="You are a visual grid inspector. Return concise JSON.",
                    image=grid_img,
                    temperature=0.0,
                    json_output=True,
                    agent_role="visual",
                    response_schema=ZoomVerifyOutput,
                )
                parsed = ZoomVerifyOutput.model_validate(safe_extract_json(raw))
                meta_combined.update(meta, grid=f"{rows}x{cols}")
                return json.dumps(parsed.model_dump(), ensure_ascii=False), meta_combined

            # Queue / line ordinal counting
            raw, meta = self.llm.call_llm(
                prompt=(
                    f"Question: {query}\n"
                    "Locate EVERY person/item in the line/sequence from front (1st) to back as {x, y, cls, target} "
                    "in 0..1000 coordinates, setting target=true ONLY for the item(s) matching the question's condition. "
                    "Also specify the line direction and direct_answer."
                ),
                system_instruction="You are a precise sequence/queue visual locator. Return compact JSON points.",
                image=image,
                temperature=0.0,
                json_output=True,
                agent_role="visual",
                response_schema=PointDetectionOutput,
            )
            parsed = PointDetectionOutput.model_validate(safe_extract_json(raw))
            deduped = deduplicate_points([p.model_dump() for p in parsed.points], radius=14.0)
            ordered = order_points_along_axis(deduped, direction=parsed.direction)
            target_ordinals = [p["ordinal"] for p in ordered if p.get("target")]
            self.python_facts = {
                "ordered_total": len(ordered),
                "python_target_ordinals": target_ordinals,
                "model_direct_answer": parsed.direct_answer,
            }
            if ordered:
                self.verification_image = draw_numbered_points(image, ordered)
                self.verification_label = f"ordered_points({len(ordered)})"
            meta_combined.update(meta, **self.python_facts)
            return json.dumps(
                {
                    "strategy": strategy,
                    "ordered_total": len(ordered),
                    "python_target_ordinals": target_ordinals,
                    "model_direct_answer": parsed.direct_answer,
                    "brief_note": parsed.brief_note,
                },
                ensure_ascii=False,
            ), meta_combined

        # 3. Side-by-side diff -> inspect full + compare halves
        if strategy == "side_by_side_diff":
            left_img, right_img = split_side_by_side(image)
            raw, meta = self.llm.call_llm(
                prompt=(
                    f"Question: {query}\n"
                    "Compare the left side and right side of this image carefully. "
                    "Identify the exact difference and provide target_box=[x1,y1,x2,y2] (0..1000) around the changed area."
                ),
                system_instruction="You are a visual forensics inspector. Return concise JSON.",
                image=image,
                temperature=0.0,
                json_output=True,
                agent_role="visual",
                response_schema=VisualInspectOutput,
            )
            parsed = VisualInspectOutput.model_validate(safe_extract_json(raw))
            meta_combined.update(meta)
            # If box is small, zoom into it for verification
            box = parsed.target_box or target_box
            if box and box_area_fraction(box) < 0.35:
                crop = crop_normalized_box(image, box, padding=0.20, min_short_side=640)
                if crop is not None:
                    self.verification_image = crop
                    self.verification_label = "diff_zoom_crop"
            return json.dumps(parsed.model_dump(), ensure_ascii=False), meta_combined

        # 4. General / zoom_read / ocr_then_web_lookup / attribute_verify
        pass1_prompt = (
            f"Question: {query}\n"
            f"Target focus: {vi.get('target_description') or query}\n"
            "1. Provide preliminary_answer based on careful visual inspection.\n"
            "2. Provide a tight target_box=[x1, y1, x2, y2] in 0..1000 coordinates around the key evidence region.\n"
            "3. Extract any relevant visible text (addresses, signs, parcel/lot numbers, labels, watermarks, brands) into extracted_text.\n"
            "4. If arithmetic is needed, list every exact number in extracted_numbers.\n"
            "5. If external web lookup is needed, suggest 1-3 targeted search_queries."
        )
        raw1, meta1 = self.llm.call_llm(
            prompt=pass1_prompt,
            system_instruction="You are a fine-grained visual inspector and OCR specialist. Return concise JSON.",
            image=image,
            temperature=0.0,
            json_output=True,
            agent_role="visual",
            response_schema=VisualInspectOutput,
        )
        parsed1 = VisualInspectOutput.model_validate(safe_extract_json(raw1))
        meta_combined.update(meta1)
        self.extracted_clues = list(parsed1.extracted_text)
        self.search_queries = list(parsed1.search_queries)

        final_visual = parsed1.model_dump()
        # Adaptive Zoom-Crop Pass 2 when target region is small or strategy demands high-res reading
        box = parsed1.target_box or target_box
        should_zoom = (
            box is not None
            and (
                box_area_fraction(box) < 0.25
                or strategy in {"zoom_read", "ocr_then_web_lookup"}
            )
            and box_area_fraction(box) < 0.65
        )
        if should_zoom:
            crop = crop_normalized_box(image, box, padding=0.20, min_short_side=640)
            if crop is not None:
                self.verification_image = crop
                self.verification_label = "zoom_crop"
                raw2, meta2 = self.llm.call_llm(
                    prompt=(
                        f"Question: {query}\n"
                        "Image 1 is the full original photo. Image 2 is a high-resolution zoomed crop of the candidate region. "
                        f"Pass-1 preliminary answer was: {parsed1.preliminary_answer!r}.\n"
                        "First confirm Image 2 actually crops the exact target asked by the question in Image 1 "
                        "(if Image 2 cropped the wrong area, rely on Image 1 instead). "
                        "Then re-read the exact text, numbers, colors, or details and provide verified_answer."
                    ),
                    system_instruction="You are verifying fine-grained details using both the full image (Image 1) and a zoomed crop (Image 2). Return concise JSON.",
                    image=[image, crop],
                    temperature=0.0,
                    json_output=True,
                    agent_role="visual",
                    response_schema=ZoomVerifyOutput,
                )
                parsed2 = ZoomVerifyOutput.model_validate(safe_extract_json(raw2))
                meta_combined["zoom_pass2"] = True
                meta_combined["pass2_duration"] = meta2.get("duration")
                final_visual["zoom_verified_answer"] = parsed2.verified_answer
                final_visual["zoom_note"] = parsed2.brief_note
                if parsed2.extracted_text:
                    self.extracted_clues = list(dict.fromkeys([*parsed2.extracted_text, *self.extracted_clues]))
                    final_visual["extracted_text"] = self.extracted_clues
                if parsed2.extracted_numbers:
                    final_visual["extracted_numbers"] = parsed2.extracted_numbers

        # Exact Python arithmetic if requested
        nums = final_visual.get("extracted_numbers") or []
        if arith_op and nums:
            calc = compute_arithmetic(nums, op=arith_op)
            if calc is not None:
                self.python_facts["python_arithmetic"] = {"op": arith_op, "inputs": nums, "result": calc}
                final_visual["python_arithmetic"] = self.python_facts["python_arithmetic"]

        return json.dumps(final_visual, ensure_ascii=False), meta_combined

    def knowledge(self, query: str, visual_text: str, plan: dict) -> tuple[str, dict]:
        prompt = (
            f"Question: {query}\n"
            f"Visual OCR & clues extracted from image: {json.dumps(self.extracted_clues, ensure_ascii=False)}\n"
            f"Suggested search queries: {json.dumps(self.search_queries, ensure_ascii=False)}\n"
            f"Visual report: {visual_text[:1800]}\n\n"
            "Use Google Search to find the exact factual answer (e.g., listing price, property tax for the asked year, "
            "zoning code, HOA requirement, school district, camera/EXIF metadata, photographer credit, or source article). "
            "Report the exact answer concisely with the supporting fact."
        )
        text, meta = self.llm.call_llm(
            prompt=prompt,
            system_instruction=(
                "You are a Web Research Specialist using Google Search grounding. "
                "Verify exact numbers, dates, addresses, and units from live search results. "
                "Be concise and direct."
            ),
            image=None,
            temperature=0.0,
            agent_role="knowledge",
            google_search=True,
        )
        g_sources = meta.get("grounding_sources") or []
        meta["live_search_sources"] = [
            {"source_id": f"web_{i}", "title": s.get("title", ""), "url": s.get("uri", ""), "type": "web"}
            for i, s in enumerate(g_sources, 1)
        ]
        meta["search_status"] = "success" if text.strip() else "empty"
        return text, meta

    def aggregate(self, query: str, visual_text: str, knowledge_text: str | None) -> tuple[str, dict]:
        payload = {
            "question": query,
            "visual_findings": visual_text,
            "python_facts": self.python_facts or None,
            "web_search_findings": knowledge_text or None,
        }
        text, meta = self.llm.call_llm(
            prompt=json.dumps(payload, ensure_ascii=False),
            system_instruction=(
                "Synthesize the visual inspection findings, Python calculations/counts, and web search results "
                "into a single concise direct answer to the question. "
                "Follow the exact output format requested in the question (e.g. single letter a/b/c/d for MCQ, "
                "yes/no, bare number for numeric, exact format template if given). "
                "Prefer zoom_verified_answer over preliminary_answer, python_arithmetic over mental math, "
                "and grounded web search results for external facts."
            ),
            image=None,
            temperature=0.0,
            agent_role="aggregator",
        )
        return text.strip(), meta

    def judge(
        self,
        image: Image.Image,
        query: str,
        draft: str,
        visual_text: str,
        knowledge_text: str | None,
    ) -> tuple[dict, dict]:
        verify_imgs = (
            [image, self.verification_image]
            if self.verification_image is not None
            else image
        )
        prompt = json.dumps(
            {
                "question": query,
                "draft_answer": draft,
                "images_supplied": (
                    ["Image 1: full original photo", f"Image 2: {self.verification_label}"]
                    if self.verification_image is not None
                    else ["Image 1: full original photo"]
                ),
                "python_facts": self.python_facts or None,
                "visual_findings": visual_text[:2000],
                "web_search_findings": (knowledge_text or "")[:1500] or None,
            },
            ensure_ascii=False,
        )
        raw, meta = self.llm.call_llm(
            prompt=prompt,
            system_instruction=(
                "You are the Visual Evidence Verifier (Judge). "
                "Independently verify draft_answer against Image 1 (full original photo) and Image 2 (zoomed crop or numbered overlay, if provided), "
                "plus Python counts/math and web search findings. "
                "If Image 2 cropped the wrong region or miscounted points, trust Image 1 and correct the answer. "
                "Return JSON with `final_answer` containing ONLY the shortest exact answer requested by the question "
                "(NO full sentence, NO explanation, NO markdown: bare letter a/b/c/d for MCQ, bare number for numeric, yes/no, "
                "or shortest exact noun phrase / requested template)."
            ),
            image=verify_imgs,
            temperature=0.0,
            json_output=True,
            agent_role="judge",
            response_schema=VisualJudgeOutput,
        )
        parsed = VisualJudgeOutput.model_validate(safe_extract_json(raw))
        normalized = normalize_owlviz_answer(parsed.final_answer, query)
        report = {
            "overall_status": "APPROVED" if parsed.verified else "REFINED_BY_JUDGE",
            "verification_status": "reviewed",
            "criteria_evaluation": {},
            "hallucination_detected": not parsed.verified,
            "hallucination_notes": parsed.correction_note,
            "final_response": normalized,
            "cited_source_ids": [],
            "sources": [],
            "verification_image_type": self.verification_label,
            "python_facts": self.python_facts,
        }
        return report, meta
