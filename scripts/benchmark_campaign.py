"""Run full-test single-model baselines sequentially with durable job checkpoints."""

import argparse
import hashlib
import json
import os
import time
from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, Field

from core.evaluation import digest
from core.model_errors import failure_info
from scripts.evaluate import ROOT, output_lock, read, save
from scripts.evaluation_job import JobDefinition, create_job, path, run_job, summarize


class CampaignDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    campaign_id: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$")
    stages: list[str] = Field(min_length=1, max_length=10)
    preflight_report: str | None = None


def create_campaign(definition, *, destination=None):
    definitions = [
        JobDefinition.model_validate(yaml.safe_load(path(p).read_text("utf-8")))
        for p in definition.stages
    ]
    if len({stage.job_id for stage in definitions}) != len(definitions):
        raise ValueError("Campaign stage IDs must be unique")
    directory = (
        Path(destination)
        if destination
        else ROOT / "reports/evaluation/campaigns" / definition.campaign_id
    )
    # Preflight stage definitions before creating directories or downloading inputs.
    for stage in definitions:
        if (ROOT / "reports/evaluation/jobs" / stage.job_id).exists():
            raise ValueError("Campaign stage already exists; use its original campaign")
    directory.mkdir(parents=True, exist_ok=False)
    jobs = []
    for stage in definitions:
        jobs.append(str(create_job(stage).resolve()))
    manifests = [read(Path(value) / "job.json") for value in jobs]
    if len({job["manifest_hash"] for job in manifests}) != 1:
        raise ValueError("Campaign stages must use the same manifest")
    image_hashes = {}
    if definition.preflight_report:
        preflight = read(path(definition.preflight_report))
        if (
            preflight.get("status") != "completed"
            or preflight.get("manifest_hash") != manifests[0]["manifest_hash"]
            or preflight.get("dataset_revision") != manifests[0]["dataset_revision"]
        ):
            raise ValueError("Campaign requires a completed preflight of the same pinned manifest")
        hashes_by_name = {
            row["image"]: row["sha256"] for row in preflight["images"] if row.get("valid")
        }
        for case in read(Path(manifests[0]["manifest"])):
            image = path(case["image_path"])
            image_hashes[str(image.resolve())] = hashes_by_name[image.name]
    save(
        directory / "campaign.json",
        {
            "definition": definition.model_dump(),
            "job_directories": jobs,
            "stage_job_hashes": {value: digest(read(Path(value) / "job.json")) for value in jobs},
            "image_hashes": image_hashes,
            "created_at": time.time(),
            "note": "Full test per stage, strict sequence. Stops on a paused stage. Multi-agent evaluation is a separate phase.",
        },
    )
    save(directory / "state.json", {"status": "queued", "stage_index": 0, "stage_count": len(jobs)})
    return directory


def campaign_summary(directory, *, write=True):
    directory = Path(directory)
    campaign = read(directory / "campaign.json")
    stages = []
    for value in campaign["job_directories"]:
        job_dir = Path(value)
        job, state = read(job_dir / "job.json"), read(job_dir / "state.json")
        stats = summarize(job_dir, job, write=False)
        raw = stats["raw_final_response_metrics"]
        active = state.get("active_shard")
        checkpoint = job_dir / active / "predictions.run.json" if active else None
        active_progress = read(checkpoint) if checkpoint and checkpoint.exists() else {}
        stages.append(
            {
                "job_id": job["definition"]["job_id"],
                "job_directory": str(job_dir),
                "status": state["status"],
                "stop_reason": state.get("stop_reason"),
                "completed_cases": stats["completed_cases"],
                "total_cases": stats["total_cases"],
                "provider_generation_requests": stats["provider_generation_requests"],
                "provider_metadata_requests": stats["provider_metadata_requests"],
                "total_tokens_with_usage": stats["total_tokens_with_usage"],
                "technical_failures": stats["technical_failures"],
                "raw_final_response_metrics": raw,
                "active_case_id": active_progress.get("active_case_id"),
                "active_shard_provider_calls": active_progress.get("provider_calls"),
                "credential_slot": active_progress.get(
                    "credential_slot", state.get("credential_slot")
                ),
            }
        )
    result = {
        "campaign_id": campaign["definition"]["campaign_id"],
        "status": read(directory / "state.json")["status"],
        "updated_at": time.time(),
        "stages": stages,
        "note": "Partial scores are not final benchmark results. All-test raw final_response scores retain failures. Upstream answers are not independently human verified.",
    }
    if write:
        save(directory / "comparison.json", result)
        lines = [
            "# VietTravelVQA-v3: single-model baselines",
            "",
            result["note"],
            "",
            "| Job | Status | Completed | EM | Token F1 | Requests | Reported tokens | Failures |",
            "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
        for stage in stages:
            scores = stage["raw_final_response_metrics"]["groups"].get("all_test", {})
            exact = f"{scores['exact_match']:.2%}" if scores else "—"
            f1 = f"{scores['token_f1']:.2%}" if scores else "—"
            lines.append(
                f"| {stage['job_id']} | {stage['status']} | {stage['completed_cases']}/{stage['total_cases']} | {exact} | {f1} | {stage['provider_generation_requests']} | {stage['total_tokens_with_usage']} | {stage['technical_failures']} |"
            )
        (directory / "comparison.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return result


def run_campaign(directory, *, demo=False, resume=False, sleep=time.sleep):
    directory = Path(directory).resolve()
    campaign = read(directory / "campaign.json")
    state = read(directory / "state.json")
    if state["status"] == "completed":
        return state
    if state["status"] != "queued" and not resume:
        raise ValueError("Existing campaign requires --resume")
    if state.get("model_mode") and state["model_mode"] != ("demo" if demo else "live"):
        raise ValueError("Cannot mix demo and live campaign stages")

    def update(**fields):
        state.update(fields, updated_at=time.time())
        save(directory / "state.json", state)

    with output_lock(directory / "worker"):
        if resume:
            (directory / "PAUSE").unlink(missing_ok=True)
        update(
            status="running",
            worker_pid=os.getpid(),
            model_mode="demo" if demo else "live",
            stop_reason=None,
        )
        try:
            for index, value in enumerate(campaign["job_directories"]):
                if (directory / "PAUSE").exists():
                    update(status="paused", stop_reason="operator_pause")
                    break
                job_dir = Path(value)
                if digest(read(job_dir / "job.json")) != campaign["stage_job_hashes"][value]:
                    raise ValueError("Campaign stage definition changed")
                job_state = read(job_dir / "state.json")
                if job_state.get("model_mode") and job_state["model_mode"] != (
                    "demo" if demo else "live"
                ):
                    raise ValueError("Cannot mix demo and live campaign stages")
                if job_state["status"] == "completed":
                    if (
                        job_state.get("completed_cases")
                        != read(job_dir / "job.json")["total_cases"]
                    ):
                        raise ValueError("Completed campaign stage has incomplete predictions")
                    continue
                for filename, expected in campaign.get("image_hashes", {}).items():
                    image = Path(filename)
                    if (
                        not image.is_file()
                        or hashlib.sha256(image.read_bytes()).hexdigest() != expected
                    ):
                        raise ValueError("Campaign image changed after preflight")
                # Across-stage pacing is retained, including after a process resume.
                previous_starts = [
                    stamp
                    for other in campaign["job_directories"][:index]
                    for checkpoint in Path(other).glob("shards/*/predictions.run.json")
                    for stamp in read(checkpoint).get("request_start_times", [])[-1:]
                ]
                if previous_starts:
                    policy = read(job_dir / "policy.snapshot.json")
                    wait = max(
                        0, max(previous_starts) + policy["request_spacing_seconds"] - time.time()
                    )
                    if wait:
                        sleep(wait)
                update(stage_index=index, active_job_directory=value)
                result = run_job(
                    job_dir, demo=demo, resume=job_state["status"] != "queued", sleep=sleep
                )
                campaign_summary(directory)
                if result["status"] != "completed":
                    update(
                        status="paused", stop_reason=result.get("stop_reason", "stage_incomplete")
                    )
                    break
            else:
                update(status="completed", stage_index=len(campaign["job_directories"]))
        except Exception as error:
            update(status="paused", stop_reason="campaign_error", error=failure_info(error))
            campaign_summary(directory)
            raise
        campaign_summary(directory)
    return state


def main():
    from dotenv import load_dotenv

    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create")
    create.add_argument(
        "--definition",
        type=Path,
        default=ROOT / "config/evaluation/viettravel-single-model-campaign.yaml",
    )
    for name in ("run", "status", "pause"):
        command = commands.add_parser(name)
        command.add_argument("directory", type=Path)
        if name == "run":
            mode = command.add_mutually_exclusive_group(required=True)
            mode.add_argument("--live", action="store_true")
            mode.add_argument("--demo", action="store_true")
            command.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    if args.command == "create":
        definition = CampaignDefinition.model_validate(
            yaml.safe_load(args.definition.read_text("utf-8"))
        )
        result = {"campaign_directory": str(create_campaign(definition))}
    elif args.command == "run":
        result = run_campaign(args.directory, demo=args.demo, resume=args.resume)
    elif args.command == "pause":
        campaign = read(args.directory / "campaign.json")
        state = read(args.directory / "state.json")
        (args.directory / "PAUSE").write_text("Pause after current case\n", encoding="utf-8")
        active = state.get("active_job_directory")
        if active and active in campaign["job_directories"]:
            (Path(active) / "PAUSE").write_text("Pause after current case\n", encoding="utf-8")
        result = {"pause_requested": True}
    else:
        result = campaign_summary(args.directory)
    print(json.dumps(result, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
