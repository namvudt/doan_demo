from io import BytesIO

from PIL import Image

from core.config import AppConfig
from scripts import benchmark_preflight
from scripts.evaluate import save


def test_preflight_reuses_only_same_config_and_unchanged_image_bytes(tmp_path, monkeypatch):
    image_path = tmp_path / "images/VN_999999.jpg"
    image_path.parent.mkdir()

    def write_image(color):
        stream = BytesIO()
        Image.new("RGB", (40, 30), color).save(stream, format="JPEG")
        image_path.write_bytes(stream.getvalue())

    write_image("white")
    manifest = tmp_path / "manifest.json"
    save(
        manifest,
        [
            {
                "case_id": "synthetic",
                "image_path": str(image_path),
                "image_family": "synthetic",
                "entity_group": "synthetic",
                "question": "Color?",
                "slots": [{"slot_id": "s", "question": "Color?", "kind": "visual"}],
            }
        ],
    )
    monkeypatch.setattr(
        benchmark_preflight,
        "read_spec",
        lambda: {"dataset": "synthetic/data", "revision": "a" * 40},
    )
    monkeypatch.setattr(benchmark_preflight, "dataset_directory", lambda _: tmp_path)
    monkeypatch.setattr(benchmark_preflight, "load_config", lambda _: AppConfig())
    calls = []

    def ensure(*args, **kwargs):
        calls.append(1)
        return image_path.read_bytes()

    monkeypatch.setattr(benchmark_preflight, "ensure_image", ensure)
    output = tmp_path / "preflight.json"
    first = benchmark_preflight.preflight(manifest, None, output)
    second = benchmark_preflight.preflight(manifest, None, output)
    assert first["status"] == second["status"] == "completed"
    assert second["reused_images"] == 1 and len(calls) == 1
    write_image("red")
    third = benchmark_preflight.preflight(manifest, None, output)
    assert third["reused_images"] == 0 and len(calls) == 2
    assert third["images"][0]["sha256"] != first["images"][0]["sha256"]
