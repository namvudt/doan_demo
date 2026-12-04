import hashlib
from io import BytesIO

import pytest
from PIL import Image
from pydantic import ValidationError

from core.config import AppConfig, ImageTransportPolicy
from core.images import encode_transport_image, transport_image_size, validate_image


@pytest.mark.parametrize("codec,mime", [("png", "image/png"), ("jpeg", "image/jpeg")])
@pytest.mark.parametrize(
    "original,expected",
    [((1536, 768), (1024, 512)), ((768, 1536), (512, 1024)), ((1536, 1536), (1024, 1024))],
)
def test_transport_resize_preserves_aspect_ratio_without_modifying_source(
    codec, mime, original, expected
):
    image = Image.new("RGB", original, (120, 160, 200))
    image.info["private-source-metadata"] = "unchanged"
    source_pixels = image.tobytes()
    policy = ImageTransportPolicy(codec=codec, max_long_side=1024)
    payload, actual_mime = encode_transport_image(image, policy)
    assert actual_mime == mime
    with Image.open(BytesIO(payload)) as transported:
        assert transported.size == expected
        assert max(transported.size) == policy.max_long_side
        assert transported.width / transported.height == image.width / image.height
        assert not transported.info.get("private-source-metadata")
    assert image.size == original and image.tobytes() == source_pixels
    assert image.info == {"private-source-metadata": "unchanged"}


@pytest.mark.parametrize("size", [(320, 240), (512, 1024), (1024, 512), (1024, 1024)])
def test_transport_resize_does_not_upscale_or_modify_in_bound_pixels(size):
    image = Image.new("RGB", size, (20, 100, 160))
    pixels = image.tobytes()
    policy = ImageTransportPolicy(max_long_side=1024)
    payload, _ = encode_transport_image(image, policy)
    with Image.open(BytesIO(payload)) as transported:
        assert transported.size == size
        assert transported.tobytes() == pixels


def test_default_transport_keeps_full_resolution():
    config = AppConfig()
    assert config.image_transport.max_long_side is None
    assert config.max_image_bytes == 10_000_000
    assert config.max_image_pixels == 20_000_000
    image = Image.new("RGB", (1600, 900), "white")
    payload, _ = encode_transport_image(image, config.image_transport)
    with Image.open(BytesIO(payload)) as transported:
        assert transported.size == image.size
        assert transported.tobytes() == image.tobytes()


def test_transport_resize_keeps_canonical_image_and_hash_at_original_resolution():
    image = Image.new("RGB", (1600, 900), "white")
    source = BytesIO()
    image.save(source, format="JPEG")
    default_config = AppConfig()
    benchmark_config = AppConfig(
        max_image_bytes=40_000_000,
        max_image_pixels=80_000_000,
        image_transport={"codec": "jpeg", "max_long_side": 1024},
    )
    before = validate_image(source.getvalue(), default_config)
    before_hash = hashlib.sha256(before).hexdigest()
    with Image.open(BytesIO(before)) as canonical:
        payload, mime = encode_transport_image(canonical, benchmark_config.image_transport)
        assert canonical.size == (1600, 900)
    with Image.open(BytesIO(payload)) as transported:
        assert transported.size == (1024, 576)
    assert mime == "image/jpeg"
    after = validate_image(source.getvalue(), benchmark_config)
    assert hashlib.sha256(after).hexdigest() == before_hash
    with Image.open(BytesIO(after)) as canonical:
        assert canonical.size == (1600, 900)


@pytest.mark.parametrize("value", [0, 511, 8193, 1024.5])
def test_resize_config_rejects_invalid_bounds(value):
    with pytest.raises(ValidationError):
        ImageTransportPolicy(max_long_side=value)


@pytest.mark.parametrize("value", [None, 512, 4096, 8192])
def test_resize_config_accepts_optional_bounded_values(value):
    assert ImageTransportPolicy(max_long_side=value).max_long_side == value


def test_encoded_byte_limit_still_applies_after_resize():
    image = Image.effect_noise((2048, 1024), 100).convert("RGB")
    policy = ImageTransportPolicy(max_long_side=512, max_encoded_bytes=1024)
    with pytest.raises(ValueError, match="transport"):
        encode_transport_image(image, policy)


@pytest.mark.parametrize("size", [(1301, 777), (777, 1301), (1537, 1025), (1200, 1), (1, 1200)])
def test_reported_transport_dimensions_match_encoded_pixels_for_noninteger_ratios(size):
    image = Image.new("RGB", size, "white")
    policy = ImageTransportPolicy(max_long_side=512)
    predicted_size = transport_image_size(image, policy)
    assert predicted_size == (
        max(1, round(size[0] * 512 / max(size))),
        max(1, round(size[1] * 512 / max(size))),
    )
    payload, _ = encode_transport_image(image, policy)
    with Image.open(BytesIO(payload)) as transported:
        assert transported.size == predicted_size
    assert max(predicted_size) == 512 and min(predicted_size) >= 1
