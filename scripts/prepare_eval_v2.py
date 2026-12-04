"""Prepare a blind, stratified validation pilot; never launch generation or replace v1 jobs."""

import argparse
import json
import random
import re

from core.evaluation import digest
from core.evidence import normalized_text
from scripts.evaluate import ROOT, read, save
from scripts.evaluation_job import JobDefinition, create_job
from scripts.viettravel import canonical_image_source, directory, read_spec

FEATURES = {
    "count": r"\b(?:bao nhieu|may cot|so luong)\b",
    "color": r"\b(?:mau gi|mau sac|mau chu dao)\b",
    "text": r"\b(?:chu|bien ten|bien hieu|bang ten|doc)\b",
    "description": r"\b(?:mo ta|giai thich|tai sao|vi sao|moi quan he|y nghia)\b",
    "geography": r"\b(?:tinh|thanh pho|quoc gia|nuoc|nam o|toa lac)\b",
    "identity": r"\b(?:ten|dia diem nao|cong trinh nao|di tich nao)\b",
}


def question_features(question):
    text = normalized_text(question)
    return {name for name, pattern in FEATURES.items() if re.search(pattern, text)}


def select_validation(rows, excluded=(), *, seed=20261130):
    """Eight rows/source, distinct images, covering intents without consulting answers."""
    excluded_ids = {row["id"] for row in excluded}
    excluded_images = {row["image"] for row in excluded}
    excluded_sources = {canonical_image_source(row) for row in excluded} - {""}
    pool = [
        row
        for row in rows
        if row["split"] == "validation"
        and row["id"] not in excluded_ids
        and row["image"] not in excluded_images
        and canonical_image_source(row) not in excluded_sources
    ]
    random.Random(seed).shuffle(pool)
    selected, images, sources = [], set(), set()
    counts = {source: 0 for source in ("original", "kg_generated", "graph_generated")}
    covered = set()
    while len(selected) < 24:
        candidates = [
            row
            for row in pool
            if counts[row["dataset_source"]] < 8
            and row["image"] not in images
            and (not canonical_image_source(row) or canonical_image_source(row) not in sources)
        ]
        if not candidates:
            raise ValueError("Insufficient distinct validation images for the fixed pilot")
        row = max(
            candidates,
            key=lambda row: (
                len(question_features(row["question"]) - covered),
                -counts[row["dataset_source"]],
            ),
        )
        selected.append(row)
        images.add(row["image"])
        if canonical_image_source(row):
            sources.add(canonical_image_source(row))
        counts[row["dataset_source"]] += 1
        covered.update(question_features(row["question"]))
    if covered != set(FEATURES):
        raise ValueError("Pilot does not cover every declared question feature")
    return selected


def prepare_pilot(*, seed=20261130):
    spec = read_spec()
    dataset = directory(spec)
    metadata = [
        json.loads(line) for line in (dataset / "metadata.jsonl").read_text("utf-8").splitlines()
    ]
    by_id = {row["id"]: row for row in metadata}
    inspected = set(spec.get("calibration_case_ids", []))
    inspected.update(spec.get("development_exposed_test_ids", []))
    # Previously generated/inspected diagnostics are development data, not fresh test evidence.
    jobs = ROOT / "reports/evaluation/jobs"
    for prediction in jobs.glob("*/shards/*/predictions.json"):
        inspected.update(row["case_id"] for row in read(prediction))
    analysis = ROOT / "reports/evaluation/viettravel-label-analysis-20261130.json"
    if analysis.exists():

        def collect_examples(value):
            if isinstance(value, dict):
                if "id" in value and "answer" in value:
                    inspected.add(value["id"])
                for child in value.values():
                    collect_examples(child)
            elif isinstance(value, list):
                for child in value:
                    collect_examples(child)

        collect_examples(read(analysis))
    prior_path = ROOT / "docs/evaluation/samples-16-summary-20261130.json"
    if prior_path.exists():
        inspected.update(row["case_id"] for row in read(prior_path).get("case_results", []))
    excluded = [by_id[key] for key in sorted(inspected) if key in by_id]
    selected = select_validation(metadata, excluded, seed=seed)
    name = "validation-pilot-v2"
    manifest = dataset / (name + ".json")
    job_names = [
        f"viettravel-validation-{mode}-v2" for mode in ("multiagent", "flash", "flash-lite")
    ]
    if manifest.exists() or any((jobs / job).exists() for job in job_names):
        raise ValueError("v2 pilot already exists; preserve its frozen inputs")
    # Reuse already validated local validation records; this preparation has no network calls.
    from scripts.viettravel import prepare_manifest

    # load_split's download helper skips valid existing files. All required raw files must exist.
    assert (dataset / "validation.jsonl").is_file()
    prepare_manifest(
        spec, "validation", selected_ids=[row["id"] for row in selected], output_name=name
    )
    provenance = read(manifest.with_suffix(".provenance.json"))
    provenance["selection"] = {
        "seed": seed,
        "per_source": 8,
        "question_features": sorted(FEATURES),
        "selected_features": {
            row["id"]: sorted(question_features(row["question"])) for row in selected
        },
        "method": "validation only, fixed source quotas, distinct images/source URLs; question features only, no answer inspection",
        "excluded_ids": sorted(inspected),
    }
    save(manifest.with_suffix(".provenance.json"), provenance)
    report_path = ROOT / "reports/evaluation/eval-v2-development-exposure.json"
    save(
        report_path,
        {"case_results": [{"case_id": row["id"], "image": row["image"]} for row in excluded]},
    )
    created = []
    for mode, job_id in zip(("multiagent", "flash", "flash-lite"), job_names, strict=True):
        profile = (
            "viettravel-multiagent-v2.yaml"
            if mode == "multiagent"
            else f"viettravel-single-{mode}-v2.yaml"
        )
        definition = JobDefinition(
            job_id=job_id,
            profile="config/evaluation/" + profile,
            policy="config/evaluation/viettravel-pilot-v2-pacing.yaml",
            execution_mode="multiagent" if mode == "multiagent" else "direct",
            exposure_report=report_path.relative_to(ROOT).as_posix(),
            shard_size=8,
            max_provider_calls=600 if mode == "multiagent" else 100,
            max_runtime_hours=4,
            max_capacity_pauses=1,
        )
        created.append(str(create_job(definition, manifest=manifest)))
    result = {
        "manifest": str(manifest),
        "manifest_hash": digest(read(manifest)),
        "jobs": created,
        "case_count": len(selected),
        "generation_started": False,
    }
    save(ROOT / "reports/evaluation/eval-v2-pilot-preparation.json", result)
    return result


if __name__ == "__main__":
    from dotenv import load_dotenv

    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=20261130)
    args = parser.parse_args()
    print(json.dumps(prepare_pilot(seed=args.seed), indent=2))
