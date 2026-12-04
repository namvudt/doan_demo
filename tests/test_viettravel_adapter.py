import pytest

from scripts.prepare_viettravel_small import select_rows
from scripts.viettravel import canonical_image_source, exposed_test_ids


def test_original_and_thumbnail_source_share_family_despite_different_ids():
    original = {
        "source_image": {"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/Example.jpg"}
    }
    thumbnail = {
        "source_image": {
            "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Example.jpg/1200px-Example.jpg"
        }
    }
    assert canonical_image_source(original) == canonical_image_source(thumbnail)
    other = {
        "source_image": {"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/Other.jpg"}
    }
    rows = [
        {**original, "id": "dev", "split": "validation"},
        {**thumbnail, "id": "test-overlap", "split": "test"},
        {**other, "id": "test-new", "split": "test"},
    ]
    assert exposed_test_ids({"calibration_case_ids": ["dev"]}, rows) == ["test-overlap"]


def test_missing_source_is_not_a_shared_family():
    rows = [{"id": "dev", "split": "validation"}, {"id": "test", "split": "test"}]
    assert exposed_test_ids({"calibration_case_ids": ["dev"]}, rows) == []


def test_small_selection_is_reproducible_stratified_and_excludes_calibration():
    rows = []
    for source in ("original", "kg_generated", "graph_generated"):
        for i in range(4):
            rows.append(
                {"id": f"{source}-{i}", "image": f"{source}-{i}.jpg", "dataset_source": source}
            )
    spec = {"calibration_case_ids": ["original-0"]}
    chosen = select_rows(spec, rows)
    assert chosen == select_rows(spec, rows)
    assert len(chosen) == len({r["image"] for r in chosen}) == 6
    assert "original-0" not in {r["id"] for r in chosen}
    assert all(
        sum(r["dataset_source"] == category for r in chosen) == 2
        for category in ("original", "kg_generated", "graph_generated")
    )


def test_new_split_excludes_previous_ids_images_source_variants_and_known_entities():
    old = {
        "id": "old",
        "image": "old.jpg",
        "wikidata_qid": "Q1",
        "source_image": {"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/Old.jpg"},
    }
    duplicates = [
        {"id": "old", "image": "different.jpg"},
        {"id": "same-image", "image": "old.jpg"},
        {
            "id": "thumbnail",
            "image": "thumbnail.jpg",
            "source_image": {
                "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Old.jpg/300px-Old.jpg"
            },
        },
        {"id": "same-entity", "image": "entity.jpg", "wikidata_qid": "Q1"},
        {"id": "exposed", "image": "exposed.jpg"},
    ]
    rows = [{**row, "dataset_source": "original"} for row in duplicates]
    for index, source in enumerate(("original", "kg_generated", "graph_generated")):
        rows.append(
            {
                "id": source,
                "image": source + ".jpg",
                "wikidata_qid": "Q" + str(index + 2),
                "dataset_source": source,
            }
        )
    selected = select_rows(
        {"development_exposed_test_ids": ["exposed"]},
        rows,
        per_source=1,
        excluded_rows=[old],
        exclude_entities=True,
    )
    assert {r["id"] for r in selected} == {"original", "kg_generated", "graph_generated"}


def test_entity_disjoint_subset_refuses_to_fill_with_duplicate_entities():
    rows = [
        {"id": source, "image": source + ".jpg", "wikidata_qid": "Q1", "dataset_source": source}
        for source in ("original", "kg_generated", "graph_generated")
    ]
    with pytest.raises(ValueError, match="Insufficient distinct images"):
        select_rows({}, rows, per_source=1, exclude_entities=True)
