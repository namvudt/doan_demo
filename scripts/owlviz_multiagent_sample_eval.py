"""Evaluate doan_demo multi-agent pipeline on a stratified 10-sample slice of OWLViz (Vertex AI)."""

from __future__ import annotations

import ast
import importlib.util
import json
import os
import re
import sys
import time
from collections import Counter
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
VIZ_ROOT = ROOT.parent / "VizInspector"
sys.path.insert(0, str(ROOT))

from core.benchmark_answers import BENCHMARK_SHORT_ANSWER_INSTRUCTION  # noqa: E402
from core.benchmark_results import technical_failure  # noqa: E402
from core.config import load_config  # noqa: E402
from core.evaluation_runtime import EvaluationGate, EvaluationPolicy, PacedLLMManager  # noqa: E402
from workflow.service import RunService  # noqa: E402

_spec = importlib.util.spec_from_file_location("owlviz_scorer", VIZ_ROOT / "scripts/scorer.py")
scorer = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(scorer)


def official_prompt() -> str:
    tree = ast.parse((VIZ_ROOT / "lmm_engines/eval.py").read_text("utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == "PROMPT_WITHOUT_REASONING" for t in node.targets
        ):
            return ast.literal_eval(node.value)
    raise ValueError("PROMPT_WITHOUT_REASONING not found")


PROMPT = official_prompt()
FORMAT_ONLY = PROMPT[: PROMPT.index("\nQuestion: {{question}}")].strip()


def qtype(q: str, ref: str) -> str:
    ql = q.lower()
    if "choose one option" in ql or re.fullmatch(r"[a-d]", ref.strip().lower()):
        return "mcq"
    if "yes/no" in ql or ref.strip().lower() in {"yes", "no"}:
        return "yes_no"
    if "numeric" in ql or re.fullmatch(r"-?\d+(\.\d+)?", ref.strip()):
        return "numeric_count"
    if "," in ref:
        return "list_multi"
    return "short_text"


def select_stratified_samples(manifest: list[dict], per_type: int = 2) -> list[dict]:
    """Deterministic canonical-order selection: 2 distinct-image samples per question type."""
    picked: list[dict] = []
    counts: Counter[str] = Counter()
    used_images: set[str] = set()
    # First pass: distinct images per type
    for c in manifest:
        if not c.get("image_available"):
            continue
        t = qtype(c["question"], c["reference"])
        if counts[t] >= per_type or c["image"] in used_images:
            continue
        picked.append({**c, "qtype": t})
        counts[t] += 1
        used_images.add(c["image"])
    # Second pass if any type still short
    for c in manifest:
        if not c.get("image_available"):
            continue
        t = qtype(c["question"], c["reference"])
        if counts[t] >= per_type or any(p["case_id"] == c["case_id"] for p in picked):
            continue
        picked.append({**c, "qtype": t})
        counts[t] += 1
    return sorted(picked, key=lambda x: x["source_row"])


def token_f1(prediction: str, reference: str) -> float:
    def toks(s: str):
        return Counter(re.findall(r"\w+", s.casefold()))

    a = toks(prediction)
    best = 0.0
    for ref in reference.split(";"):
        b = toks(ref)
        denom = sum(a.values()) + sum(b.values())
        best = max(best, 1.0 if denom == 0 else 2 * sum((a & b).values()) / denom)
    return best


def relaxed_option_match(prediction: str, reference: str) -> bool:
    if scorer.match_answer_with_gt(prediction, reference):
        return True
    ref_clean = reference.strip().lower()
    if re.fullmatch(r"[a-d]", ref_clean):
        m = re.match(r"^\s*([a-d])[\.\)\:\s]", prediction.strip().lower())
        if m and m.group(1) == ref_clean:
            return True
    return False


class OwlVizMultiAgentManager(PacedLLMManager):
    def for_run(self, *, benchmark=False):
        return OwlVizMultiAgentManager(
            gate=self.gate,
            config=self.config.model_copy(deep=True),
            credentials=self._credentials,
        )

    def call_llm(self, *args, **kwargs):
        if kwargs.get("system_instruction") == BENCHMARK_SHORT_ANSWER_INSTRUCTION:
            kwargs["system_instruction"] = BENCHMARK_SHORT_ANSWER_INSTRUCTION + "\n" + FORMAT_ONLY
        return super().call_llm(*args, **kwargs)


def main():
    load_dotenv(ROOT / ".env", override=True)
    os.environ["LANGSMITH_TRACING"] = "false"
    os.environ["LANGCHAIN_TRACING_V2"] = "false"

    manifest = json.loads((VIZ_ROOT / "data/owlviz_manifest.json").read_text(encoding="utf-8"))
    samples = select_stratified_samples(manifest, per_type=2)
    out_dir = ROOT / "reports/evaluation/owlviz-multiagent-10-samples-20261205"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "selected_samples.json").write_text(
        json.dumps(samples, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    single_flash = {
        json.loads(line)["case_id"]: json.loads(line)
        for line in (
            VIZ_ROOT / "reports/owlviz-single-vertex-20261205/gemini-3.5-flash.jsonl"
        ).read_text(encoding="utf-8").splitlines()
        if line.strip()
    }
    single_flash_sem = {
        json.loads(line)["case_id"]: json.loads(line)
        for line in (
            VIZ_ROOT / "reports/owlviz-single-vertex-20261205/gemini-3.5-flash.semantic.jsonl"
        ).read_text(encoding="utf-8").splitlines()
        if line.strip()
    }
    single_lite = {
        json.loads(line)["case_id"]: json.loads(line)
        for line in (
            VIZ_ROOT / "reports/owlviz-single-vertex-20261205/gemini-3.5-flash-lite.jsonl"
        ).read_text(encoding="utf-8").splitlines()
        if line.strip()
    }
    single_lite_sem = {
        json.loads(line)["case_id"]: json.loads(line)
        for line in (
            VIZ_ROOT / "reports/owlviz-single-vertex-20261205/gemini-3.5-flash-lite.semantic.jsonl"
        ).read_text(encoding="utf-8").splitlines()
        if line.strip()
    }

    config = load_config(ROOT / "config/evaluation/viettravel-multiagent-v3.yaml")
    policy = EvaluationPolicy(
        request_spacing_seconds=2.0,
        case_spacing_seconds=1.0,
        quota_cooldown_seconds=45.0,
        high_demand_backoff_seconds=20.0,
        max_cases=20,
        max_provider_calls=200,
        transient_retries=2,
        transient_backoff_seconds=15.0,
    )
    gate = EvaluationGate(policy)
    manager = OwlVizMultiAgentManager(gate=gate, config=config, credentials=dict(os.environ))
    service = RunService(manager, benchmark=True)

    results = []
    for idx, sample in enumerate(samples, 1):
        cid = sample["case_id"]
        img_path = VIZ_ROOT / sample["image"]
        print(f"[{idx}/{len(samples)}] Running {cid} ({sample['qtype']})...", flush=True)
        started = time.monotonic()
        res_obj = service.run(img_path.read_bytes(), sample["question"])
        res = res_obj.model_dump(mode="json") if hasattr(res_obj, "model_dump") else dict(res_obj)
        dur = round(time.monotonic() - started, 2)
        pred = (res.get("final_response") or "").strip()
        failed = technical_failure(res)
        em = False if failed else bool(scorer.match_answer_with_gt(pred, sample["reference"]))
        opt_em = False if failed else relaxed_option_match(pred, sample["reference"])
        f1 = 0.0 if failed else token_f1(pred, sample["reference"])
        calls = res.get("calls") or []
        tok = sum((c.get("usage") or {}).get("total_token_count") or 0 for c in calls)
        think_tok = sum((c.get("usage") or {}).get("thoughts_token_count") or 0 for c in calls)
        row = {
            "case_id": cid,
            "qtype": sample["qtype"],
            "question": sample["question"],
            "image": sample["image"],
            "reference": sample["reference"],
            "multiagent": {
                "prediction": pred,
                "official_em": em,
                "relaxed_option_em": opt_em,
                "token_f1": round(f1, 4),
                "technical_failure": failed,
                "answer_status": res.get("answer_status"),
                "grounded_status": ((res.get("judge_report") or {}).get("benchmark_answer") or {}).get("grounded_answer_status"),
                "recognition": res.get("recognition"),
                "selected_agents": (res.get("plan") or {}).get("selected_agents"),
                "regions_count": len(res.get("regions") or []),
                "cited_sources": len((res.get("judge_report") or {}).get("cited_source_ids") or []),
                "calls_count": len(calls),
                "roles_called": [c.get("agent_role") for c in calls],
                "total_tokens": tok,
                "thinking_tokens": think_tok,
                "duration_seconds": dur,
                "errors": res.get("errors") or [],
            },
            "single_flash": {
                "prediction": single_flash[cid]["prediction"],
                "official_em": single_flash[cid]["official_em"],
                "semantic_match": single_flash_sem[cid]["match"],
                "duration_seconds": single_flash[cid]["duration_seconds"],
                "total_tokens": (single_flash[cid].get("usage") or {}).get("total_token_count"),
            },
            "single_flash_lite": {
                "prediction": single_lite[cid]["prediction"],
                "official_em": single_lite[cid]["official_em"],
                "semantic_match": single_lite_sem[cid]["match"],
                "duration_seconds": single_lite[cid]["duration_seconds"],
                "total_tokens": (single_lite[cid].get("usage") or {}).get("total_token_count"),
            },
            "raw_multiagent_result": res,
        }
        results.append(row)
        print(
            f"  -> ref={sample['reference']!r} | MA={pred!r} (EM={em}, {len(calls)} calls, {tok} tok, {dur}s) "
            f"| SF_EM={single_flash[cid]['official_em']} (Sem={single_flash_sem[cid]['match']}) "
            f"| SFL_EM={single_lite[cid]['official_em']} (Sem={single_lite_sem[cid]['match']})",
            flush=True,
        )
        # Checkpoint after each sample
        (out_dir / "results.json").write_text(
            json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8"
        )
    manager.close()
    print("\n=== COMPLETED 10-SAMPLE OWLVIZ MULTI-AGENT EVAL ===", flush=True)


if __name__ == "__main__":
    main()
