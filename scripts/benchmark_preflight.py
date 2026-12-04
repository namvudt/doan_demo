"""Download and validate all pinned test images before a paid benchmark starts."""

import argparse
import hashlib
import json
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
from pathlib import Path

from PIL import Image

from core.config import load_config
from core.evaluation import digest, validate_manifest
from core.images import encode_transport_image, transport_image_size, validate_image
from core.model_errors import failure_info
from scripts.evaluate import ROOT, read, save
from scripts.viettravel import directory as dataset_directory
from scripts.viettravel import ensure_image, read_spec


def preflight(manifest, profile, output, *, workers=2):
    spec = read_spec()
    config = load_config(profile)
    cases = validate_manifest(read(manifest), allow_draft=True)
    images = sorted({Path(case.image_path).name for case in cases})
    report = {
        "dataset": spec["dataset"],
        "dataset_revision": spec["revision"],
        "manifest_hash": digest(read(manifest)),
        "cases": len(cases),
        "image_count": len(images),
        "status": "running",
        "images": [],
        "generation_requests": 0,
        "image_transport": config.image_transport.model_dump(),
        "max_image_bytes": config.max_image_bytes,
        "max_image_pixels": config.max_image_pixels,
    }
    previous = read(output) if output.exists() else {}
    reusable = all(
        previous.get(key) == report[key]
        for key in (
            "dataset_revision",
            "manifest_hash",
            "image_transport",
            "max_image_bytes",
            "max_image_pixels",
        )
    )
    if reusable:
        for row in previous.get("images", []):
            cached = dataset_directory(spec) / "images" / row["image"]
            if (
                row.get("valid")
                and row["image"] in images
                and cached.is_file()
                and hashlib.sha256(cached.read_bytes()).hexdigest() == row["sha256"]
            ):
                report["images"].append(row)
    report["reused_images"] = len(report["images"])
    checked = {row["image"] for row in report["images"]}
    save(output, report)

    def check(name):
        for attempt in range(5):
            try:
                data = ensure_image(spec, name, max_bytes=config.max_image_bytes)
                normalized = validate_image(data, config)
                with Image.open(BytesIO(normalized)) as image:
                    dimensions = transport_image_size(image, config.image_transport)
                    encoded, mime = encode_transport_image(image, config.image_transport)
                return {
                    "image": name,
                    "valid": True,
                    "bytes": len(data),
                    "sha256": hashlib.sha256(data).hexdigest(),
                    "canonical_sha256": hashlib.sha256(normalized).hexdigest(),
                    "transport_size": list(dimensions),
                    "transport_bytes": len(encoded),
                    "transport_mime": mime,
                }
            except Exception as error:
                if attempt == 4 or isinstance(error, ValueError):
                    return {"image": name, "valid": False, "error": failure_info(error)}
                time.sleep(2**attempt)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        pending = {pool.submit(check, name): name for name in images if name not in checked}
        for future in as_completed(pending):
            row = future.result()
            report["images"].append(row)
            report["updated_at"] = time.time()
            save(output, report)
            print(
                json.dumps(
                    {
                        "validated": len(report["images"]),
                        "total": len(images),
                        "image": row["image"],
                        "valid": row["valid"],
                    }
                ),
                flush=True,
            )
    report["images"].sort(key=lambda row: row["image"])
    report["invalid_images"] = sum(not row["valid"] for row in report["images"])
    report["total_image_bytes"] = sum(row.get("bytes", 0) for row in report["images"])
    report["status"] = "failed" if report["invalid_images"] else "completed"
    save(output, report)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument(
        "--profile", type=Path, default=ROOT / "config/evaluation/viettravel-single-flash.yaml"
    )
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = preflight(args.manifest, args.profile, args.output)
    print(json.dumps({key: value for key, value in result.items() if key != "images"}), flush=True)
    if result["invalid_images"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
