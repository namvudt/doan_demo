from pathlib import Path

from PIL import Image

from core.benchmark_answers import normalize_owlviz_answer
from core.config import AppConfig, load_config
from core.visual_tools import (
    box_area_fraction,
    compute_arithmetic,
    count_points_by_class,
    crop_normalized_box,
    deduplicate_points,
    draw_numbered_grid,
    draw_numbered_points,
    order_points_along_axis,
    ordinal_str,
    split_side_by_side,
)


def test_normalize_owlviz_answer_formats():
    assert (
        normalize_owlviz_answer(
            "a. More than 8",
            "How many books? Choose one option: a. More than 8 b. Less than 8",
        )
        == "a"
    )
    assert (
        normalize_owlviz_answer(
            "Based on the image...\nFinal answer: **12**",
            "What is the number? Provide a numeric answer.",
        )
        == "12"
    )
    assert normalize_owlviz_answer("Yes, someone is looking.", "Is anyone looking? Provide a yes/no answer.") == "yes"
    assert normalize_owlviz_answer("True.", "True or false: There are 5 cans.") == "TRUE"
    assert normalize_owlviz_answer("White.", "What is the color of the roof? Provide a one-word answer.") == "White"
    assert (
        normalize_owlviz_answer(
            "hijabs: 1, hats: 0, headsets: 7",
            "Provide the answer in this format: '[object name 1]: [count]'",
        )
        == "hijabs: 1, hats: 0, headsets: 7"
    )


def test_visual_tools_crop_grid_points_and_math():
    img = Image.new("RGB", (1000, 800), color=(200, 200, 200))
    crop = crop_normalized_box(img, [730, 280, 830, 490], padding=0.2, min_short_side=640)
    assert crop is not None
    assert min(crop.size) >= 500
    assert abs(box_area_fraction([730, 280, 830, 490]) - 0.021) < 1e-6

    grid = draw_numbered_grid(img, 3, 4)
    assert grid.size == img.size

    pts = [
        {"x": 100, "y": 200, "cls": "umbrella"},
        {"x": 105, "y": 204, "cls": "umbrella"},  # duplicate within NMS radius
        {"x": 400, "y": 200, "cls": "umbrella"},
        {"x": 600, "y": 200, "cls": "hat"},
    ]
    deduped = deduplicate_points(pts, radius=18.0)
    assert len(deduped) == 3
    assert count_points_by_class(deduped) == {"umbrella": 2, "hat": 1}

    ordered = order_points_along_axis(deduped, direction="left_to_right")
    assert [p["ordinal"] for p in ordered] == ["1st", "2nd", "3rd"]
    assert ordinal_str(11) == "11th" and ordinal_str(18) == "18th" and ordinal_str(21) == "21st"

    overlay = draw_numbered_points(img, ordered)
    assert overlay.size == img.size

    left, right = split_side_by_side(img)
    assert left.size == (500, 800) and right.size == (500, 800)

    assert compute_arithmetic(["1,500,000,000", "2,219,043,616"], op="sum") == "3,719,043,616"


def test_owlviz_profile_loads_and_legacy_snapshot_unchanged():
    legacy = AppConfig()
    assert "domain_profile" not in legacy.snapshot()
    owlviz_cfg = load_config(Path("config/evaluation/owlviz-multiagent-v1.yaml"))
    assert owlviz_cfg.domain_profile == "visual_inspection"
    assert owlviz_cfg.snapshot()["domain_profile"] == "visual_inspection"
    assert owlviz_cfg.roles["coordinator"].thinking_level == "low"
    assert owlviz_cfg.roles["visual"].thinking_level == "high"
