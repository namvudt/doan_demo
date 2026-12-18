import json
from io import BytesIO

import pytest
from PIL import Image
from pydantic import ValidationError

from core.config import AppConfig
from core.evidence import stable_id
from core.geometry import BBox
from core.images import image_bytes, validate_image
from core.tools import ToolExecutor, crop_root
from tests.conftest import FakeLLM


@pytest.fixture
def asymmetric_image():
    image = Image.new("RGB", (100, 60), "blue")
    image.paste("red", (10, 30, 40, 54))
    return image_bytes(image)


def test_named_bbox_retains_asymmetric_legacy_crop_pixels(asymmetric_image):
    legacy = [0.1, 0.5, 0.4, 0.9]
    box = BBox.coerce({"xmin": 0.1, "ymin": 0.5, "xmax": 0.4, "ymax": 0.9})
    assert box.to_list() == legacy
    assert box.area_fraction() == pytest.approx(0.12)
    original = crop_root(asymmetric_image, legacy)
    assert crop_root(asymmetric_image, box) == original
    assert crop_root(asymmetric_image, box.model_dump()) == original
    with Image.open(BytesIO(original)) as cropped:
        assert cropped.size == (30, 24)
        assert cropped.getextrema() == ((255, 255), (0, 0), (0, 0))
    with pytest.raises(ValidationError):
        box.xmin = 0.2


@pytest.mark.parametrize(
    "box",
    [
        [100, 200, 500, 900],
        [0.7, 0.1, 0.2, 0.8],
        [0.1, 0.8, 0.5, 0.2],
        [0.1, 0.2, 0.1, 0.8],
        [0, 0, float("nan"), 1],
        [0, 0, 1, float("inf")],
        [0, 0, 1],
        [False, 0, 1, 1],
        ["0", 0, 1, 1],
        {"xmin": 0, "ymin": 0, "xmax": 1, "ymax": 1, "scale": 1000},
    ],
)
def test_bbox_rejects_invalid_coordinates_without_guessing(box, asymmetric_image):
    with pytest.raises(ValueError):
        BBox.coerce(box)
    with pytest.raises(ValueError):
        crop_root(asymmetric_image, box)


def test_zoom_is_bounded_and_does_not_downsample(asymmetric_image):
    box = [0.1, 0.5, 0.4, 0.9]
    with Image.open(BytesIO(crop_root(asymmetric_image, box, min_short_side=640))) as crop:
        assert crop.size == (120, 96)
    with Image.open(
        BytesIO(crop_root(asymmetric_image, box, min_short_side=48, max_upscale=4))
    ) as crop:
        assert crop.size == (60, 48)
    assert crop_root(asymmetric_image, box, min_short_side=12) == crop_root(asymmetric_image, box)


@pytest.mark.parametrize(
    "options",
    [
        {"min_short_side": 0},
        {"min_short_side": 4097},
        {"min_short_side": True},
        {"min_short_side": 640, "max_upscale": float("nan")},
        {"min_short_side": 640, "max_upscale": 5},
        {"min_short_side": 640, "max_upscale": 0.5},
    ],
)
def test_zoom_rejects_invalid_limits(asymmetric_image, options):
    with pytest.raises(ValueError):
        crop_root(asymmetric_image, [0, 0, 1, 1], **options)


def test_zoom_descriptor_is_reproducible_and_legacy_id_unchanged(asymmetric_image):
    tools = ToolExecutor(FakeLLM(), asymmetric_image)
    region = {"box": [0.1, 0.5, 0.4, 0.9], "purpose": "Read synthetic text"}
    descriptor, _ = tools.crop(region)
    expected = {
        "root_id": tools.root_id,
        "box": region["box"],
        "purpose": region["purpose"],
        "preprocess": tools.policy.image.preprocess,
    }
    assert descriptor == {**expected, "region_id": stable_id("region", expected)}
    zoomed, data = tools.crop(region, min_short_side=640, max_upscale=3)
    assert zoomed["region_id"] != descriptor["region_id"]
    assert zoomed["zoom"] == {"min_short_side": 640, "max_upscale": 3.0}
    assert data == crop_root(
        asymmetric_image, zoomed["box"], zoomed["preprocess"], **zoomed["zoom"]
    )
    repeated, repeated_data = tools.crop(region, min_short_side=640, max_upscale=3)
    assert (repeated, repeated_data) == (zoomed, data)
    assert tools.calls[-1]["cached"]


def test_zoomed_ocr_coordinates_map_back_to_root(asymmetric_image):
    def behavior(role, kwargs):
        return json.dumps(
            {"readable": True, "lines": [{"text": "Synthetic", "box": [0.2, 0.25, 0.8, 0.75]}]}
        )

    tools = ToolExecutor(FakeLLM(behavior), asymmetric_image)
    descriptor, data = tools.crop({"box": [0.1, 0.5, 0.4, 0.9]}, min_short_side=640)
    tools.ocr(descriptor, data)
    assert tools.evidence[0]["box"] == pytest.approx([0.16, 0.6, 0.34, 0.8])
    assert BBox.coerce(descriptor["box"]).map_local([0, 0, 1, 1]).to_list() == descriptor["box"]


def test_crop_uses_exif_normalized_root_coordinates():
    image = Image.new("RGB", (100, 60), "blue")
    image.paste("red", (0, 0, 50, 60))
    image.getexif()[274] = 6
    output = BytesIO()
    image.save(output, format="JPEG", exif=image.getexif())
    normalized = validate_image(output.getvalue(), AppConfig())
    with Image.open(BytesIO(normalized)) as root:
        assert root.size == (60, 100)
    with Image.open(BytesIO(crop_root(normalized, [0, 0, 1, 0.4]))) as cropped:
        assert cropped.size == (60, 40)
        red, green, blue = cropped.getpixel((30, 20))
        assert red > 200 and green < 30 and blue < 30
