"""Run the frozen validation pilot sequentially and report readiness for review."""

import argparse
import json
import time

from scripts.evaluate import ROOT, read, save
from scripts.evaluation_job import run_job, summarize


def pilot_report():
    prepared = read(ROOT / "reports/evaluation/eval-v2-pilot-preparation.json")
    results = []
    from pathlib import Path

    for folder in prepared["jobs"]:
        directory = Path(folder)
        job = read(directory / "job.json")
        assert job["upstream_split"] == "validation" and job["total_cases"] == 24
        state = read(directory / "state.json")
        stats = summarize(directory, job, write=False)
        results.append(
            {
                "job_id": job["definition"]["job_id"],
                "status": state["status"],
                "stop_reason": state.get("stop_reason"),
                "completed_cases": stats["completed_cases"],
                "total_cases": job["total_cases"],
                "provider_generation_requests": stats["provider_generation_requests"],
                "provider_metadata_requests": stats["provider_metadata_requests"],
                "technical_failures": stats["technical_failures"],
                "total_tokens_with_usage": stats["total_tokens_with_usage"],
                "metrics": stats["raw_final_response_metrics"],
            }
        )
    complete = all(result["status"] == "completed" for result in results)
    technically_clean = complete and all(result["technical_failures"] == 0 for result in results)
    report = {
        "updated_at": time.time(),
        "phase": "validation_pilot_v2",
        "manifest_hash": prepared["manifest_hash"],
        "status": "completed" if complete else "incomplete",
        "technical_gate_passed": technically_clean,
        "full_benchmark_started": False,
        "review_required": "Inspect answer completeness and supported claims on validation before freezing full benchmark. Technical completion alone is insufficient.",
        "jobs": results,
    }
    save(ROOT / "reports/evaluation/eval-v2-pilot-results.json", report)
    return report


def run_pilot(*, resume=False):
    from pathlib import Path

    prepared = read(ROOT / "reports/evaluation/eval-v2-pilot-preparation.json")
    for folder in prepared["jobs"]:
        directory = Path(folder)
        job = read(directory / "job.json")
        assert job["upstream_split"] == "validation" and job["total_cases"] == 24
        state = read(directory / "state.json")
        if state["status"] == "completed":
            continue
        if state["status"] != "queued" and not resume:
            raise ValueError("Existing pilot requires --resume after checkpoint review")
        try:
            state = run_job(directory, resume=state["status"] != "queued")
        finally:
            pilot_report()
        if state["status"] != "completed":
            break
    return pilot_report()


if __name__ == "__main__":
    from dotenv import load_dotenv

    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("run", "status"))
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    result = run_pilot(resume=args.resume) if args.command == "run" else pilot_report()
    print(json.dumps(result, ensure_ascii=True, indent=2))
