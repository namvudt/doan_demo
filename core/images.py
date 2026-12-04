"""Image validation and stable input identities."""

import hashlib
import json
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

from core.config import AppConfig


def validate_image(data: bytes, config: AppConfig) -> bytes:
    if not data or len(data) > config.max_image_bytes:
        raise ValueError("Ảnh trống hoặc vượt giới hạn dung lượng.")
    try:
        with Image.open(BytesIO(data)) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("Chỉ hỗ trợ JPEG, PNG và WebP.")
            if image.width * image.height > config.max_image_pixels:
                raise ValueError("Ảnh vượt giới hạn số pixel.")
            image.load()
            normalized = ImageOps.exif_transpose(image).convert("RGB")
            normalized.info.clear()
            output = BytesIO()
            normalized.save(output, format="PNG")
            return output.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Không đọc được dữ liệu ảnh.") from exc


def image_bytes(image: Image.Image) -> bytes:
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def transport_image_size(image: Image.Image, policy) -> tuple[int, int]:
    """Return the exact provider dimensions without allocating another image.

    The longest side is capped only when requested. The other side is rounded to
    its nearest pixel, so normalized coordinates retain their aspect geometry.
    """
    width, height = image.size
    max_long_side = getattr(policy, "max_long_side", None)
    if max_long_side is None or max(width, height) <= max_long_side:
        return width, height
    if width >= height:
        return max_long_side, max(1, round(height * max_long_side / width))
    return max(1, round(width * max_long_side / height)), max_long_side


def encode_transport_image(image: Image.Image, policy) -> tuple[bytes, str]:
    """Encode a provider-only asset without changing canonical pixels or coordinates.

    Canonical validation, hashes and evidence retain their original PNG representation.
    Optional transport downscaling preserves aspect ratio and never upscales. It
    does not modify the supplied image or the canonical validation/hash input.
    """
    converted = image.convert("RGB")
    converted.info.clear()
    dimensions = transport_image_size(image, policy)
    if dimensions != converted.size:
        converted = converted.resize(dimensions, Image.Resampling.LANCZOS, reducing_gap=3.0)
    output = BytesIO()
    if policy.codec == "jpeg":
        converted.save(output, format="JPEG", quality=policy.jpeg_quality, subsampling=0)
        media_type = "image/jpeg"
    else:
        converted.save(output, format="PNG")
        media_type = "image/png"
    content = output.getvalue()
    if len(content) > policy.max_encoded_bytes:
        raise ValueError("Ảnh gửi model vượt giới hạn dung lượng transport đã cấu hình.")
    return content, media_type


def fingerprint(
    data: bytes, query: str, audience: str, config_hash: str, *, location_hint=None
) -> str:
    payload = [hashlib.sha256(data).hexdigest(), query.strip(), audience, config_hash]
    if location_hint:
        payload.append(location_hint)
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False).encode()).hexdigest()
