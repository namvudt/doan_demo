"""Cost-efficient LLM Semantic Match evaluator for VietTravel jobs (Vertex AI)."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import sys
import time
from collections import defaultdict
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.oauth2 import service_account
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from core.benchmark_results import technical_failure  # noqa: E402
from scripts.evaluation_job import reference_agreement  # noqa: E402

DEFAULT_JUDGE_MODEL = "gemini-2.5-flash-lite"

JUDGE_SYSTEM_PROMPT = """You are a strict, fair Vietnamese/English VQA semantic equivalence judge.
For each item, decide whether `candidate` conveys the SAME factual answer as at least one answer in `references` for the given `question`.

Rules:
- Mark match=true if the candidate gives the same core factual answer as a reference, even if:
  * phrased shorter or longer (e.g., candidate "Núi" matches reference "Đó là Núi Sam, thuộc loại hình núi." when asked for terrain type; "An Giang" matches "Đó là Núi Sam, thuộc An Giang."; "Thánh Giuse" matches "Thờ Thánh Giuse.")
  * uses equivalent Vietnamese/English wording, synonyms, standard abbreviations, or equivalent number/date formatting.
- Mark match=false if the candidate:
  * states a wrong entity, wrong number, wrong date, wrong location, or contradicts the reference
  * answers a different object than what was asked (e.g., describes the main building when asked about the nearest landmark)
  * refuses, says "không rõ" / "chưa đủ thông tin", or asks for clarification without giving the answer
  * is too vague/generic to satisfy the key fact required by the question and reference.

Return JSON matching the schema with one judgment per input item id. Keep `reason` very short (<= 10 words)."""


class ItemJudgment(BaseModel):
    id: str = Field(description="Exact item id from input")
    match: bool = Field(description="True if semantically equivalent to reference")
    reason: str = Field(description="Very short reason (<= 10 words)")


class BatchJudgments(BaseModel):
    judgments: list[ItemJudgment]


def make_vertex_client(sa_path: Path, project: str | None = None, location: str = "global") -> genai.Client:
    info = json.loads(sa_path.read_text(encoding="utf-8"))
    creds = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/cloud-platform"]
    )
    return genai.Client(
        vertexai=True,
        project=project or info["project_id"],
        location=location,
        credentials=creds,
        http_options=types.HttpOptions(
            timeout=60000,
            retry_options=types.HttpRetryOptions(attempts=4, max_delay=30.0),
        ),
    )


def load_job_records(job_dir: Path):
    job = json.loads((job_dir / "job.json").read_text(encoding="utf-8"))
    manifest = json.loads(Path(job["manifest"]).read_text(encoding="utf-8"))
    cases = {c["case_id"]: c for c in manifest}
    provenance_path = Path(job["manifest"]).with_suffix(".provenance.json")
    source_kinds = (
        json.loads(provenance_path.read_text(encoding="utf-8")).get("case_sources", {})
        if provenance_path.exists()
        else {}
    )
    ledger_path = job_dir / "exposure.json"
    ledger = (
        json.loads(ledger_path.read_text(encoding="utf-8"))
        if ledger_path.exists()
        else {"case_flags": {}}
    )
    records = []
    for shard in sorted(job_dir.glob("shards/*/predictions.json")):
        records.extend(json.loads(shard.read_text(encoding="utf-8")))
    return job, cases, source_kinds, ledger, records


def ref_length_bucket(refs: list[str]) -> str:
    n = min((len(r.split()) for r in refs if r.strip()), default=0)
    if n <= 5:
        return "reference_length:1-5"
    if n <= 20:
        return "reference_length:6-20"
    return "reference_length:21+"


def judge_batch(
    client: genai.Client,
    model: str,
    batch: list[dict],
) -> tuple[dict[str, dict], dict]:
    payload = [
        {
            "id": item["case_id"],
            "question": item["question"],
            "references": item["references"],
            "candidate": item["candidate"],
        }
        for item in batch
    ]
    prompt = json.dumps(payload, ensure_ascii=False)
    for attempt in range(4):
        try:
            resp = client.models.generate_content(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=JUDGE_SYSTEM_PROMPT,
                    temperature=0.0,
                    max_output_tokens=2048,
                    response_mime_type="application/json",
                    response_json_schema=BatchJudgments.model_json_schema(),
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                ),
            )
            parsed = BatchJudgments.model_validate_json(resp.text)
            by_id = {j.id: {"match": j.match, "reason": j.reason} for j in parsed.judgments}
            usage = resp.usage_metadata.model_dump(mode="json") if resp.usage_metadata else {}
            return by_id, usage
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2.0 * (2**attempt))
    return {}, {}


def evaluate_job(
    job_dir: Path,
    out_jsonl: Path,
    client: genai.Client,
    model: str = DEFAULT_JUDGE_MODEL,
    batch_size: int = 20,
    workers: int = 6,
) -> dict:
    job, cases, source_kinds, ledger, records = load_job_records(job_dir)
    existing: dict[str, dict] = {}
    if out_jsonl.exists():
        for line in out_jsonl.read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                existing[row["case_id"]] = row

    to_judge = []
    auto_rows = []
    for rec in records:
        cid = rec["case_id"]
        if cid in existing:
            continue
        case = cases[cid]
        refs = case["slots"][0]["accepted_answers"]
        res = rec["result"]
        failed = technical_failure(res)
        cand = (res.get("final_response") or "").strip()
        em, f1 = reference_agreement(cand, refs) if not failed else (0, 0.0)
        if failed or not cand:
            auto_rows.append(
                {
                    "case_id": cid,
                    "match": False,
                    "source": "technical_failure" if failed else "empty",
                    "reason": "technical_failure" if failed else "empty_response",
                    "exact_match": 0,
                    "token_f1": 0.0,
                }
            )
        elif em == 1:
            auto_rows.append(
                {
                    "case_id": cid,
                    "match": True,
                    "source": "exact_match",
                    "reason": "exact_match",
                    "exact_match": 1,
                    "token_f1": float(f1),
                }
            )
        else:
            to_judge.append(
                {
                    "case_id": cid,
                    "question": case["question"],
                    "references": refs,
                    "candidate": cand,
                    "exact_match": int(em),
                    "token_f1": float(f1),
                }
            )

    out_jsonl.parent.mkdir(parents=True, exist_ok=True)
    if auto_rows:
        with out_jsonl.open("a", encoding="utf-8") as fh:
            for row in auto_rows:
                fh.write(json.dumps(row, ensure_ascii=False) + "\n")
                existing[row["case_id"]] = row

    batches = [to_judge[i : i + batch_size] for i in range(0, len(to_judge), batch_size)]
    total_prompt_tok = 0
    total_out_tok = 0
    total_calls = 0
    started = time.monotonic()
    print(
        f"[{job_dir.name}] total={len(records)} cached/auto={len(existing)} "
        f"llm_items={len(to_judge)} batches={len(batches)} model={model}",
        flush=True,
    )

    if batches:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            future_map = {
                pool.submit(judge_batch, client, model, batch): batch for batch in batches
            }
            done_batches = 0
            for future in concurrent.futures.as_completed(future_map):
                batch = future_map[future]
                by_id, usage = future.result()
                total_calls += 1
                total_prompt_tok += int(usage.get("prompt_token_count") or 0)
                total_out_tok += int(usage.get("candidates_token_count") or 0)
                new_rows = []
                missing_items = []
                for item in batch:
                    cid = item["case_id"]
                    judged = by_id.get(cid)
                    if judged is None:
                        missing_items.append(item)
                    else:
                        new_rows.append(
                            {
                                "case_id": cid,
                                "match": bool(judged["match"]),
                                "source": "llm_judge",
                                "reason": judged["reason"],
                                "exact_match": item["exact_match"],
                                "token_f1": item["token_f1"],
                            }
                        )
                # Retry any missing IDs individually if model omitted one
                if missing_items:
                    sub_by_id, sub_usage = judge_batch(client, model, missing_items)
                    total_calls += 1
                    total_prompt_tok += int(sub_usage.get("prompt_token_count") or 0)
                    total_out_tok += int(sub_usage.get("candidates_token_count") or 0)
                    for item in missing_items:
                        cid = item["case_id"]
                        judged = sub_by_id.get(cid) or {"match": False, "reason": "judge_omitted"}
                        new_rows.append(
                            {
                                "case_id": cid,
                                "match": bool(judged["match"]),
                                "source": "llm_judge",
                                "reason": judged["reason"],
                                "exact_match": item["exact_match"],
                                "token_f1": item["token_f1"],
                            }
                        )
                with out_jsonl.open("a", encoding="utf-8") as fh:
                    for row in new_rows:
                        fh.write(json.dumps(row, ensure_ascii=False) + "\n")
                        existing[row["case_id"]] = row
                done_batches += 1
                if done_batches % 10 == 0 or done_batches == len(batches):
                    print(
                        f"  [{job_dir.name}] batches {done_batches}/{len(batches)} "
                        f"({time.monotonic() - started:.1f}s)",
                        flush=True,
                    )

    # Aggregate statistics across all groups
    groups: dict[str, list[dict]] = defaultdict(list)
    case_flags = ledger.get("case_flags", {})
    for rec in records:
        cid = rec["case_id"]
        row = existing[cid]
        case = cases[cid]
        refs = case["slots"][0]["accepted_answers"]
        src = source_kinds.get(cid, "unclassified")
        groups["all_test"].append(row)
        groups[f"source:{src}"].append(row)
        groups[ref_length_bucket(refs)].append(row)
        if case_flags.get(cid):
            groups["known_exposed"].append(row)
        else:
            groups["not_known_exposed"].append(row)

    summary_groups = {}
    for gname, rows in sorted(groups.items()):
        n = len(rows)
        summary_groups[gname] = {
            "cases": n,
            "semantic_match": sum(1 for r in rows if r["match"]) / n if n else 0.0,
            "semantic_correct": sum(1 for r in rows if r["match"]),
            "exact_match": sum(r["exact_match"] for r in rows) / n if n else 0.0,
            "token_f1": sum(r["token_f1"] for r in rows) / n if n else 0.0,
            "technical_failures": sum(1 for r in rows if r["source"] == "technical_failure"),
        }
    return {
        "job": job_dir.name,
        "judge_model": model,
        "cases_evaluated": len(records),
        "judge_calls_this_run": total_calls,
        "judge_prompt_tokens_this_run": total_prompt_tok,
        "judge_output_tokens_this_run": total_out_tok,
        "duration_seconds_this_run": round(time.monotonic() - started, 2),
        "groups": summary_groups,
    }


def main():
    load_dotenv(ROOT / ".env", override=True)
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=DEFAULT_JUDGE_MODEL)
    parser.add_argument("--batch-size", type=int, default=20)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument(
        "--out-dir",
        default=str(ROOT / "reports/evaluation/semantic-match-20261205"),
    )
    parser.add_argument("jobs", nargs="+", help="Job directory paths")
    args = parser.parse_args()

    sa_rel = os.getenv("VERTEX_CREDENTIALS_PATH", ".secrets/vertex-sa.json")
    sa_path = Path(sa_rel) if Path(sa_rel).is_absolute() else ROOT / sa_rel
    client = make_vertex_client(
        sa_path,
        project=os.getenv("VERTEX_PROJECT") or None,
        location=os.getenv("VERTEX_LOCATION") or "global",
    )
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    all_summaries = {}
    for job_arg in args.jobs:
        job_dir = Path(job_arg) if Path(job_arg).is_absolute() else ROOT / job_arg
        summary = evaluate_job(
            job_dir,
            out_dir / f"{job_dir.name}.jsonl",
            client,
            model=args.model,
            batch_size=args.batch_size,
            workers=args.workers,
        )
        all_summaries[job_dir.name] = summary
        (out_dir / f"{job_dir.name}.summary.json").write_text(
            json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
        )
    (out_dir / "summary_all.json").write_text(
        json.dumps(all_summaries, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print("\n=== SEMANTIC MATCH SUMMARY ===")
    for name, s in all_summaries.items():
        g = s["groups"]["all_test"]
        print(
            f"{name}: cases={g['cases']} EM={g['exact_match']*100:.2f}% "
            f"F1={g['token_f1']*100:.2f}% Semantic={g['semantic_match']*100:.2f}% "
            f"({g['semantic_correct']}/{g['cases']})"
        )


if __name__ == "__main__":
    main()
