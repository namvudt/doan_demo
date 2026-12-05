"""Durable OWLViz 248-question Multi-Agent evaluation runner (Vertex AI)."""

from __future__ import annotations

import argparse
import concurrent.futures
import csv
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

from core.benchmark_results import technical_failure  # noqa: E402
from core.config import load_config  # noqa: E402
from core.gateway import LLMManager  # noqa: E402
from workflow.service import RunService  # noqa: E402

_spec = importlib.util.spec_from_file_location("owlviz_scorer", VIZ_ROOT / "scripts/scorer.py")
scorer = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(scorer)


def norm_q(q: str) -> str:
    s = (q or "").replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", s.strip()).lower()


def load_248_dataset() -> list[dict]:
    """Load exact 1-to-1 mapped 248 rows from data_to_submit.csv with verified local images."""
    with (VIZ_ROOT / "data/data_to_submit.csv").open("r", encoding="utf-8-sig", newline="") as f:
        rows_248 = list(csv.DictReader(f))
    m251 = json.loads((VIZ_ROOT / "data/owlviz_manifest.json").read_text(encoding="utf-8"))
    dl_path = VIZ_ROOT / "data/download-recovery-20261205.json"
    url_to_img = {}
    if dl_path.is_file():
        dl = json.loads(dl_path.read_text(encoding="utf-8")).get("downloaded", {})
        url_to_img = {v["url"]: k for k, v in dl.items()}

    m_by_q: dict[str, list[dict]] = {}
    for m in m251:
        m_by_q.setdefault(norm_q(m["question"]), []).append(m)

    used: set[str] = set()
    dataset: list[dict] = []
    for idx, r in enumerate(rows_248):
        nq = norm_q(r["question"])
        img_hint = url_to_img.get((r.get("image_url_1") or "").strip())
        cands = [m for m in m_by_q.get(nq, []) if m["case_id"] not in used]
        if img_hint:
            ic = [m for m in cands if m["image"] == img_hint]
            if ic:
                cands = ic
        if cands:
            m = min(cands, key=lambda x: abs(x["source_row"] - idx))
        elif idx == 9:
            m = next(x for x in m251 if x["case_id"] == "owlviz_009")
        elif idx == 11:
            m = next(x for x in m251 if x["case_id"] == "owlviz_011")
        elif idx == 123:
            m = next(x for x in m251 if x["case_id"] == "owlviz_124")
        else:
            raise RuntimeError(f"Could not map row {idx}: {r['question']}")
        used.add(m["case_id"])
        dataset.append(
            {
                "row_index": idx,
                "csv_id": r["id"],
                "case_id": m["case_id"],
                "question": r["question"],
                "reference": r["true_answer"],
                "image": m["image"],
            }
        )
    assert len(dataset) == 248 and len({d["case_id"] for d in dataset}) == 248
    return dataset


def select_dev30(dataset: list[dict]) -> list[dict]:
    """Deterministic 30-sample dev set: includes the 10 pilot samples + 20 spanning all capabilities."""
    priority_ids = [
        # Original 10 stratified pilot samples (direct before/after comparison!)
        "owlviz_000", "owlviz_001", "owlviz_002", "owlviz_003", "owlviz_005",
        "owlviz_008", "owlviz_012", "owlviz_021", "owlviz_055", "owlviz_062",
        # Hardest failure examples across all 8 capability groups:
        "owlviz_004", "owlviz_006", "owlviz_013", "owlviz_020", "owlviz_022",
        "owlviz_032", "owlviz_034", "owlviz_035", "owlviz_061", "owlviz_069",
        "owlviz_073", "owlviz_101", "owlviz_112",
        # Newly unlocked real-estate / parcel lookup cases (lotforsale):
        "owlviz_194", "owlviz_195", "owlviz_200", "owlviz_204", "owlviz_213",
        "owlviz_225", "owlviz_245",
    ]
    by_id = {d["case_id"]: d for d in dataset}
    selected = [by_id[cid] for cid in priority_ids if cid in by_id]
    for d in dataset:
        if len(selected) >= 30:
            break
        if d["case_id"] not in {s["case_id"] for s in selected}:
            selected.append(d)
    return selected[:30]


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


def run_case(config, sample: dict) -> dict:
    cid = sample["case_id"]
    img_path = VIZ_ROOT / sample["image"]
    img_bytes = img_path.read_bytes()
    started = time.monotonic()
    last_err = None
    res_dict = None
    for attempt in range(1, 4):
        mgr = LLMManager(config=config, credentials=dict(os.environ))
        service = RunService(mgr, benchmark=False)
        try:
            res_obj = service.run(img_bytes, sample["question"])
            res_dict = res_obj.model_dump(mode="json") if hasattr(res_obj, "model_dump") else dict(res_obj)
            if not technical_failure(res_dict):
                break
            last_err = res_dict.get("errors")
        except Exception as exc:
            last_err = f"{type(exc).__name__}: {str(exc)[:180]}"
        finally:
            mgr.close()
        if attempt < 3:
            time.sleep(10.0 * attempt)

    dur = round(time.monotonic() - started, 2)
    if res_dict is None:
        return {
            "case_id": cid,
            "question": sample["question"],
            "image": sample["image"],
            "reference": sample["reference"],
            "prediction": "",
            "status": "error",
            "official_em": False,
            "relaxed_option_em": False,
            "token_f1": 0.0,
            "duration_seconds": dur,
            "calls_count": 0,
            "total_tokens": 0,
            "thinking_tokens": 0,
            "strategy": None,
            "web_used": False,
            "error": str(last_err),
        }

    pred = (res_dict.get("final_response") or "").strip()
    failed = technical_failure(res_dict) or not pred
    em = False if failed else bool(scorer.match_answer_with_gt(pred, sample["reference"]))
    opt_em = False if failed else relaxed_option_match(pred, sample["reference"])
    f1 = 0.0 if failed else token_f1(pred, sample["reference"])
    calls = res_dict.get("calls") or []
    tok = sum((c.get("usage") or {}).get("total_token_count") or 0 for c in calls)
    think = sum((c.get("usage") or {}).get("thoughts_token_count") or 0 for c in calls)
    plan = res_dict.get("plan") or {}
    vi = plan.get("visual_inspection") or {}
    return {
        "case_id": cid,
        "question": sample["question"],
        "image": sample["image"],
        "reference": sample["reference"],
        "prediction": pred,
        "status": "error" if failed else "success",
        "official_em": em,
        "relaxed_option_em": opt_em,
        "token_f1": round(f1, 4),
        "duration_seconds": dur,
        "calls_count": len(calls),
        "roles_called": [c.get("agent_role") for c in calls],
        "total_tokens": tok,
        "thinking_tokens": think,
        "strategy": vi.get("strategy"),
        "web_used": "knowledge_agent" in (plan.get("selected_agents") or []),
        "verification_image_type": (res_dict.get("judge_report") or {}).get("verification_image_type"),
        "judge_status": (res_dict.get("judge_report") or {}).get("overall_status"),
        "errors": res_dict.get("errors") or [],
    }


def main():
    load_dotenv(ROOT / ".env", override=True)
    os.environ["LANGSMITH_TRACING"] = "false"
    os.environ["LANGCHAIN_TRACING_V2"] = "false"

    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["dev30", "full248"], default="dev30")
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument(
        "--config",
        default=str(ROOT / "config/evaluation/owlviz-multiagent-v1.yaml"),
    )
    parser.add_argument(
        "--out-dir",
        default=str(ROOT / "reports/evaluation/owlviz-multiagent-v1-20261205"),
    )
    args = parser.parse_args()

    dataset = load_248_dataset()
    samples = select_dev30(dataset) if args.mode == "dev30" else dataset
    config = load_config(Path(args.config))

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    out_jsonl = out_dir / "predictions.jsonl"

    existing: dict[str, dict] = {}
    if out_jsonl.exists():
        for line in out_jsonl.read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                if r.get("status") == "success":
                    existing[r["case_id"]] = r

    pending = [s for s in samples if s["case_id"] not in existing]
    print(
        f"[OWLViz MA-v1 {args.mode}] total={len(samples)} cached={len(samples) - len(pending)} "
        f"pending={len(pending)} workers={args.workers}",
        flush=True,
    )

    started = time.monotonic()
    if pending:
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = {pool.submit(run_case, config, s): s for s in pending}
            done = 0
            for fut in concurrent.futures.as_completed(futs):
                row = fut.result()
                with out_jsonl.open("a", encoding="utf-8") as fh:
                    fh.write(json.dumps(row, ensure_ascii=False) + "\n")
                existing[row["case_id"]] = row
                done += 1
                print(
                    f"  [{done:3d}/{len(pending)}] {row['case_id']} ({row.get('strategy')}, web={row.get('web_used')}) "
                    f"| ref={row['reference']!r} | pred={row['prediction']!r} | EM={row['official_em']} "
                    f"| {row['calls_count']} calls, {row['total_tokens']} tok, {row['duration_seconds']}s",
                    flush=True,
                )

    rows = [existing[s["case_id"]] for s in samples if s["case_id"] in existing]
    n = len(rows)
    em_c = sum(1 for r in rows if r["official_em"])
    opt_c = sum(1 for r in rows if r["relaxed_option_em"])
    ok_c = sum(1 for r in rows if r["status"] == "success")
    summary = {
        "mode": args.mode,
        "cases": n,
        "succeeded": ok_c,
        "failed": n - ok_c,
        "official_em": em_c / n if n else 0.0,
        "official_em_correct": em_c,
        "relaxed_option_em": opt_c / n if n else 0.0,
        "relaxed_option_em_correct": opt_c,
        "token_f1": sum(r["token_f1"] for r in rows) / n if n else 0.0,
        "mean_seconds": sum(r["duration_seconds"] for r in rows) / n if n else 0.0,
        "mean_tokens": sum(r["total_tokens"] for r in rows) / n if n else 0.0,
        "total_tokens": sum(r["total_tokens"] for r in rows),
        "wall_seconds_this_run": round(time.monotonic() - started, 1),
    }
    (out_dir / f"summary_{args.mode}.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print("\n=== SUMMARY ===", json.dumps(summary, indent=2, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
