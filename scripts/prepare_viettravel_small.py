"""Create a reproducible small subset without selecting on reference answers."""

import argparse
import json
import random
from pathlib import Path

from core.evaluation import digest
from scripts.evaluate import read, save
from scripts.viettravel import (
    SPEC,
    canonical_image_source,
    directory,
    load_split,
    prepare_manifest,
    read_spec,
)


def select_rows(
    spec, rows, *, seed=20261127, per_source=2, excluded_rows=(), exclude_entities=False
):
    if per_source < 1:
        raise ValueError("per_source must be positive")
    excluded_ids = set(spec.get("calibration_case_ids", [])) | set(
        spec.get("development_exposed_test_ids", [])
    )
    previous = [*excluded_rows, *[r for r in rows if r["id"] in excluded_ids]]
    excluded_ids.update(r["id"] for r in previous)
    excluded_images = {r["image"] for r in previous}
    excluded_sources = {canonical_image_source(r) for r in previous} - {""}
    excluded_entities = {r["wikidata_qid"] for r in previous if r.get("wikidata_qid")}
    pool = [
        r
        for r in rows
        if r["id"] not in excluded_ids
        and r["image"] not in excluded_images
        and canonical_image_source(r) not in excluded_sources
        and (not exclude_entities or r.get("wikidata_qid") not in excluded_entities)
    ]
    rng = random.Random(seed)
    selected, used_images, used_sources, used_entities = [], set(), set(), set()
    for source in ("original", "kg_generated", "graph_generated"):
        candidates = [r for r in pool if r["dataset_source"] == source]
        rng.shuffle(candidates)
        count = 0
        for row in candidates:
            origin = canonical_image_source(row)
            entity = row.get("wikidata_qid")
            if (
                row["image"] in used_images
                or (origin and origin in used_sources)
                or (exclude_entities and entity and entity in used_entities)
            ):
                continue
            selected.append(row)
            used_images.add(row["image"])
            if origin:
                used_sources.add(origin)
            if entity:
                used_entities.add(entity)
            count += 1
            if count == per_source:
                break
        if count != per_source:
            raise ValueError("Insufficient distinct images for stratified selection")
    rng.shuffle(selected)
    return selected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", type=Path, default=SPEC)
    parser.add_argument("--split", choices=("validation", "test"), default="validation")
    parser.add_argument("--seed", type=int, default=20261127)
    parser.add_argument("--per-source", type=int, default=2)
    parser.add_argument("--output-name")
    parser.add_argument("--exclude-manifest", type=Path, action="append", default=[])
    parser.add_argument("--exclude-entities", action="store_true")
    args = parser.parse_args()
    spec = read_spec(args.spec)
    name = args.output_name or args.split + "-small-v1"
    target = directory(spec) / (name + ".json")
    if target.exists() or target.with_suffix(".provenance.json").exists():
        parser.error("Subset already exists; choose a new output name")
    rows = load_split(spec, args.split)
    metadata = {
        r["id"]: r
        for r in map(
            json.loads, (directory(spec) / "metadata.jsonl").read_text("utf-8").splitlines()
        )
    }
    excluded_ids = set(spec.get("calibration_case_ids", [])) | set(
        spec.get("development_exposed_test_ids", [])
    )
    exclusions = []
    for path in args.exclude_manifest:
        records = read(path)
        identifiers = {r["case_id"] for r in records}
        if not identifiers <= metadata.keys():
            parser.error("Excluded manifest contains IDs outside the pinned dataset")
        excluded_ids.update(identifiers)
        exclusions.append({"path": path.as_posix(), "manifest_hash": digest(records)})
    previous = [metadata[key] for key in sorted(excluded_ids)]
    selected = select_rows(
        spec,
        rows,
        seed=args.seed,
        per_source=args.per_source,
        excluded_rows=previous,
        exclude_entities=args.exclude_entities,
    )
    manifest = prepare_manifest(
        spec,
        args.split,
        selected_ids=[r["id"] for r in selected],
        output_name=name,
    )
    provenance = read(manifest.with_suffix(".provenance.json"))
    provenance["selection"] = {
        "seed": args.seed,
        "per_source": args.per_source,
        "exclude_entities": args.exclude_entities,
        "excluded_case_ids": sorted(excluded_ids),
        "excluded_manifests": exclusions,
        "note": "Selected using IDs, source categories and image/entity metadata, not answers. "
        "URL/QID checks do not prove visual or semantic independence.",
    }
    save(manifest.with_suffix(".provenance.json"), provenance)
    print(
        json.dumps(
            {
                "manifest": str(manifest),
                "split": args.split,
                "seed": args.seed,
                "cases": [{"id": r["id"], "source": r["dataset_source"]} for r in selected],
            }
        )
    )


if __name__ == "__main__":
    main()
