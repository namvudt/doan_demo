import json

import pytest
from PIL import Image

from core.config import load_config
from core.evidence import Observation, Region, VisualFindings, parse_visual_findings
from core.images import image_bytes
from core.schemas import ExecutionPlan
from tests.conftest import FakeLLM
from workflow.accuracy import AccuracyContext


def context(*, match="matched", enabled=True, max_regions=3, historical=False, recognition=False):
    config = load_config("config/hanoi-evidence-hybrid.yaml")
    image_policy = config.accuracy.image.model_copy(
        update={"judge_crop_enabled": enabled, "max_regions": max_regions}
    )
    config = config.model_copy(
        update={"accuracy": config.accuracy.model_copy(update={"image": image_policy})}
    )

    def respond(role, kwargs):
        assert role == "judge"
        payload = json.loads(kwargs["prompt"])
        checks = (
            [
                {"region_id": crop["region_id"], "target_match": match}
                for crop in payload["verification_crops"]
            ]
            if match
            else []
        )
        evidence_id = "source" if historical else "visual"
        result = {
            "claims": [
                {
                    "slot_id": "answer",
                    "text": "A carved panel is visible.",
                    "kind": "historical" if historical else "visual",
                    "verdict": "supported",
                    "evidence_ids": [evidence_id],
                    "quotations": [
                        {"evidence_id": "source", "quote": "Documented restoration of Test."}
                    ]
                    if historical
                    else [],
                }
            ],
            "crop_checks": checks,
        }
        if recognition:
            result["recognition"] = {
                "status": "probable",
                "entity_id": "test",
                "evidence_ids": ["visual", "second"],
                "explanation": "Distinctive configuration",
            }
        return json.dumps(result)

    image = Image.new("RGB", (400, 200), "green")
    manager = FakeLLM(respond, config)
    ctx = AccuracyContext(manager, image_bytes(image))
    ctx.slots = [
        {
            "slot_id": "answer",
            "question": "Describe the panel",
            "evidence_type": "historical" if historical else "visual",
        }
    ]
    ctx.evidence = [
        {
            "evidence_id": "visual",
            "kind": "visual",
            "text": "A carved panel is visible.",
            "version": ctx.tools.root_id,
            "region_id": "panel",
            "box": [0.1, 0.2, 0.4, 0.6],
        }
    ]
    ctx.tools.regions = [
        {
            "region_id": "panel",
            "root_id": ctx.tools.root_id,
            "box": [0.1, 0.2, 0.4, 0.6],
            "purpose": "Panel",
            "preprocess": "none",
        }
    ]
    if historical or recognition:
        ctx.candidates = [{"entity_id": "test", "name": "Test"}]
        ctx.identity_resolved = True
    if historical:
        ctx.evidence.append(
            {
                "evidence_id": "source",
                "kind": "source",
                "source_id": "web_test",
                "text": "Documented restoration of Test.",
                "version": "source-v1",
                "entity_id": "test",
            }
        )
    if recognition:
        ctx.evidence.append(
            {
                "evidence_id": "second",
                "kind": "visual",
                "text": "A distinctive roof is visible.",
                "version": ctx.tools.root_id,
            }
        )
        ctx.candidate_support = [
            {
                "entity_id": "test",
                "name": "Test",
                "basis": "distinctive_configuration",
                "evidence_ids": ["visual", "second"],
                "explanation": "Two distinguishing features",
            }
        ]
    return ctx, manager, image


def test_named_model_boxes_serialize_as_legacy_lists():
    named = {"xmin": 0.1, "ymin": 0.2, "xmax": 0.8, "ymax": 0.6}
    expected = [0.1, 0.2, 0.8, 0.6]
    assert Region(box=named).model_dump()["box"] == expected
    assert Observation(text="panel", box=named).model_dump()["box"] == expected
    for schema in (ExecutionPlan, VisualFindings):
        bbox = schema.model_json_schema()["$defs"]["BBox"]
        assert set(bbox["required"]) == set(named)
    # Existing runs/fixtures are still valid input, and invalid model geometry is discarded.
    assert Region(box=expected).box == expected
    findings, warnings = parse_visual_findings(
        {
            "observations": [{"text": "panel", "box": {**named, "xmax": 800}}],
        }
    )
    assert findings.observations[0].box is None
    assert warnings[0]["code"] == "invalid_box_discarded"


@pytest.mark.parametrize(
    "match,error",
    [
        ("matched", None),
        ("mismatched", "crop_target_mismatch"),
        ("uncertain", "crop_target_unverified"),
        (None, "crop_target_unverified"),
    ],
)
def test_judge_checks_crop_target_before_supporting_claim(match, error):
    ctx, manager, image = context(match=match)
    report, meta = ctx.review("Describe the panel", "Full draft", image, [])
    assert len(manager.calls) == 1
    assert len(manager.history[0]["image"]) == 2
    assert manager.history[0]["image"][0] is image
    assert manager.history[0]["image"][1].size == (480, 320)
    assert len(report["verification_crops"]) == 1
    assert meta["verification_crops"] == report["verification_crops"]
    assert ctx.claims[0]["verdict"] == ("insufficient" if error else "supported")
    if error:
        assert error in ctx.claims[0]["gate_errors"]


def test_same_box_visual_and_ocr_evidence_share_one_crop_check():
    ctx, manager, image = context(match="mismatched")
    ctx.evidence.append(
        {
            "evidence_id": "ocr",
            "kind": "ocr",
            "text": "Test panel",
            "region_id": "ocr-panel",
            "box": [0.1, 0.2, 0.4, 0.6],
            "version": "ocr-v1",
        }
    )
    ctx.tools.regions.append({**ctx.tools.regions[0], "region_id": "ocr-panel"})
    report, _ = ctx.review("Describe the panel", "Draft", image, [])
    assert len(report["verification_crops"]) == 1
    assert set(report["verification_crops"][0]["evidence_ids"]) == {"visual", "ocr"}
    assert ctx.claims[0]["verdict"] == "insufficient"


def test_crop_mismatch_does_not_discard_independently_sourced_history():
    ctx, _, image = context(match="mismatched", historical=True)
    ctx.review("Documented restoration", "Full draft", image, [])
    assert ctx.claims[0]["verdict"] == "supported"
    assert ctx.claims[0]["quotations"][0]["evidence_id"] == "source"


@pytest.mark.parametrize(
    "match,expected", [("matched", "probable"), ("mismatched", "unrecognized")]
)
def test_recognition_cannot_reuse_rejected_crop_evidence(match, expected):
    ctx, _, image = context(match=match, recognition=True)
    ctx.review("Identify the building", "Full draft", image, [])
    assert ctx.recognition["status"] == expected


def test_review_reuses_saved_crop_descriptor_without_spending_tool_budget_again():
    ctx, manager, image = context()
    first, _ = ctx.review("Describe the panel", "Full draft", image, [])
    calls = len(ctx.tools.calls)
    second, _ = ctx.review("Describe the panel", "Full draft", image, [])
    assert first["verification_crops"] == second["verification_crops"]
    assert len(ctx.tools.calls) == calls == 1
    assert len(manager.calls) == 2


@pytest.mark.parametrize("enabled,max_regions", [(False, 3), (True, 0)])
def test_legacy_or_exhausted_crop_budget_still_reviews_original(enabled, max_regions):
    ctx, manager, image = context(enabled=enabled, max_regions=max_regions)
    report, meta = ctx.review("Describe the panel", "Full draft", image, [])
    assert manager.history[0]["image"] is image
    assert report["verification_crops"] == []
    assert ctx.claims[0]["verdict"] == "supported"
    assert len(manager.calls) == 1
    if enabled:
        assert meta["crop_errors"][0]["code"] == "ToolBudgetExceeded"


def test_malformed_saved_geometry_falls_back_to_original():
    ctx, manager, image = context()
    ctx.tools.regions[0]["box"] = [0.1, 0.2, 400, 0.6]
    _, meta = ctx.review("Describe the panel", "Full draft", image, [])
    assert manager.history[0]["image"] is image
    assert meta["crop_errors"][0]["code"] == "invalid_crop_geometry"
