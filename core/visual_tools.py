"""Deterministic visual inspection tools (zoom-crop, grid overlay, NMS counting, math)."""

from __future__ import annotations

import math
from collections import Counter
from decimal import Decimal, InvalidOperation
from typing import Iterable

from PIL import Image, ImageDraw, ImageFont


def _normalize_box(box: Iterable[float]) -> tuple[float, float, float, float] | None:
    vals = [float(v) for v in box]
    if len(vals) != 4:
        return None
    x1, y1, x2, y2 = vals
    # Support both 0..1 and 0..1000 coordinate conventions
    if max(abs(x1), abs(y1), abs(x2), abs(y2)) > 1.5:
        x1, y1, x2, y2 = x1 / 1000.0, y1 / 1000.0, x2 / 1000.0, y2 / 1000.0
    x1, x2 = max(0.0, min(x1, x2)), min(1.0, max(x1, x2))
    y1, y2 = max(0.0, min(y1, y2)), min(1.0, max(y1, y2))
    if x2 - x1 < 0.005 or y2 - y1 < 0.005:
        return None
    return (x1, y1, x2, y2)


def box_area_fraction(box: Iterable[float]) -> float:
    norm = _normalize_box(box)
    if norm is None:
        return 1.0
    x1, y1, x2, y2 = norm
    return max(0.0, (x2 - x1) * (y2 - y1))


def crop_normalized_box(
    image: Image.Image,
    box: Iterable[float],
    *,
    padding: float = 0.18,
    min_short_side: int = 640,
) -> Image.Image | None:
    """Crop a normalized region from the high-resolution image with padding and smart upscaling."""
    norm = _normalize_box(box)
    if norm is None:
        return None
    w, h = image.size
    x1, y1, x2, y2 = norm
    bw, bh = x2 - x1, y2 - y1
    pad_x = max(bw * padding, 0.02)
    pad_y = max(bh * padding, 0.02)
    px1 = max(0, int((x1 - pad_x) * w))
    py1 = max(0, int((y1 - pad_y) * h))
    px2 = min(w, int((x2 + pad_x) * w))
    py2 = min(h, int((y2 + pad_y) * h))
    if px2 - px1 < 8 or py2 - py1 < 8:
        return None
    cropped = image.crop((px1, py1, px2, py2)).convert("RGB")
    cw, ch = cropped.size
    short = min(cw, ch)
    if short < min_short_side:
        scale = min(4.0, min_short_side / max(1, short))
        cropped = cropped.resize((int(cw * scale), int(ch * scale)), Image.Resampling.LANCZOS)
    return cropped


def draw_numbered_grid(
    image: Image.Image,
    rows: int,
    cols: int,
    *,
    start: int = 1,
) -> Image.Image:
    """Draw a high-contrast numbered rows x cols grid (top-to-bottom, left-to-right)."""
    rows = max(1, min(12, int(rows)))
    cols = max(1, min(12, int(cols)))
    canvas = image.convert("RGB").copy()
    draw = ImageDraw.Draw(canvas)
    w, h = canvas.size
    line_w = max(2, min(w, h) // 250)
    cell_w = w / cols
    cell_h = h / rows
    for c in range(1, cols):
        x = int(c * cell_w)
        draw.line([(x, 0), (x, h)], fill=(255, 40, 40), width=line_w)
    for r in range(1, rows):
        y = int(r * cell_h)
        draw.line([(0, y), (w, y)], fill=(255, 40, 40), width=line_w)
    font_size = max(18, int(min(cell_w, cell_h) * 0.22))
    try:
        font = ImageFont.truetype("arial.ttf", font_size)
    except Exception:
        font = ImageFont.load_default()
    idx = start
    for r in range(rows):
        for c in range(cols):
            cx = int(c * cell_w + 8)
            cy = int(r * cell_h + 8)
            label = str(idx)
            bbox = draw.textbbox((cx, cy), label, font=font)
            pad = 4
            draw.rectangle(
                [bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad],
                fill=(0, 0, 0),
                outline=(255, 220, 0),
                width=2,
            )
            draw.text((cx, cy), label, fill=(255, 220, 0), font=font)
            idx += 1
    return canvas


def draw_numbered_points(
    image: Image.Image,
    points: list[dict],
) -> Image.Image:
    """Overlay numbered circles at (x, y) in 0..1000 coordinates for visual verification."""
    canvas = image.convert("RGB").copy()
    draw = ImageDraw.Draw(canvas)
    w, h = canvas.size
    radius = max(10, min(w, h) // 65)
    try:
        font = ImageFont.truetype("arial.ttf", max(12, int(radius * 1.2)))
    except Exception:
        font = ImageFont.load_default()
    for i, pt in enumerate(points, 1):
        x = float(pt.get("x", 0))
        y = float(pt.get("y", 0))
        if x <= 1.5 and y <= 1.5:
            px, py = int(x * w), int(y * h)
        else:
            px, py = int(x / 1000.0 * w), int(y / 1000.0 * h)
        color = (255, 40, 40) if pt.get("target", True) else (40, 160, 255)
        draw.ellipse(
            [px - radius, py - radius, px + radius, py + radius],
            fill=color,
            outline=(255, 255, 255),
            width=2,
        )
        draw.text((px - radius // 2, py - radius // 2), str(i), fill=(255, 255, 255), font=font)
    return canvas


def split_side_by_side(image: Image.Image) -> tuple[Image.Image, Image.Image]:
    """Split a side-by-side comparison image into (left, right) halves."""
    w, h = image.size
    mid = w // 2
    return image.crop((0, 0, mid, h)).convert("RGB"), image.crop((mid, 0, w, h)).convert("RGB")


def deduplicate_points(points: list[dict], radius: float = 18.0) -> list[dict]:
    """Distance-based NMS on 0..1000 point coordinates within the same class."""
    kept: list[dict] = []
    for pt in points:
        try:
            x = float(pt["x"])
            y = float(pt["y"])
        except (KeyError, TypeError, ValueError):
            continue
        if x <= 1.5 and y <= 1.5:
            x, y = x * 1000.0, y * 1000.0
        cls = str(pt.get("cls") or "item").strip().lower()
        duplicate = False
        for existing in kept:
            if existing["cls"] == cls and math.hypot(existing["x"] - x, existing["y"] - y) < radius:
                duplicate = True
                break
        if not duplicate:
            kept.append({**pt, "x": round(x, 1), "y": round(y, 1), "cls": cls})
    return kept


def count_points_by_class(points: list[dict]) -> dict[str, int]:
    counts = Counter(str(pt.get("cls") or "item").strip().lower() for pt in points)
    return dict(counts)


def ordinal_str(n: int) -> str:
    if 10 <= (n % 100) <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def order_points_along_axis(
    points: list[dict],
    direction: str = "auto",
) -> list[dict]:
    """Sort points along queue/line axis and attach 1-based ordinal indices."""
    if not points:
        return []
    xs = [float(p["x"]) for p in points]
    ys = [float(p["y"]) for p in points]
    if direction == "left_to_right":
        ordered = sorted(points, key=lambda p: (float(p["x"]), float(p["y"])))
    elif direction == "right_to_left":
        ordered = sorted(points, key=lambda p: (-float(p["x"]), float(p["y"])))
    elif direction == "top_to_bottom":
        ordered = sorted(points, key=lambda p: (float(p["y"]), float(p["x"])))
    elif direction == "bottom_to_top":
        ordered = sorted(points, key=lambda p: (-float(p["y"]), float(p["x"])))
    else:
        if (max(xs) - min(xs)) >= (max(ys) - min(ys)):
            ordered = sorted(points, key=lambda p: (float(p["x"]), float(p["y"])))
        else:
            ordered = sorted(points, key=lambda p: (float(p["y"]), float(p["x"])))
    return [{**p, "index": i, "ordinal": ordinal_str(i)} for i, p in enumerate(ordered, 1)]


def compute_arithmetic(values: Iterable[str | int | float], op: str = "sum") -> str | None:
    """Exact Decimal arithmetic for visual math questions (sum/diff/product/avg)."""
    nums: list[Decimal] = []
    for raw in values:
        s = str(raw).replace(",", "").replace("$", "").replace("%", "").strip()
        try:
            nums.append(Decimal(s))
        except InvalidOperation:
            continue
    if not nums:
        return None
    if op == "sum":
        res = sum(nums, Decimal(0))
    elif op == "diff" and len(nums) >= 2:
        res = nums[0] - sum(nums[1:], Decimal(0))
    elif op == "product":
        res = Decimal(1)
        for n in nums:
            res *= n
    elif op == "avg":
        res = sum(nums, Decimal(0)) / Decimal(len(nums))
    else:
        res = sum(nums, Decimal(0))
    if res == res.to_integral_value():
        return f"{int(res):,}" if abs(int(res)) >= 10000 else str(int(res))
    return format(res.normalize(), "f")
