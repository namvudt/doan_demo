"""Alias spelling must not cause false recognition conflict or erase source text."""

import json

from core.config import RecognitionPolicy, RetrievalPolicy
from core.entities import EntityCatalog, canonical_entity_name, entity_name_key, mentions
from core.evidence import RecognitionAssessment, VisualFindings
from core.recognition import candidate_support, check_recognition
from core.search import HeritageSearchEngine, relevant_passage, retrieval_plan

CANONICAL = "Bảo tàng Lịch sử Thành phố Hồ Chí Minh"
ABBREVIATED = "Bảo tàng Lịch sử TP. Hồ Chí Minh"


def test_unknown_city_aliases_share_id_without_dropping_site_or_location(tmp_path):
    catalog = EntityCatalog(tmp_path / "missing.json")
    candidates = catalog.candidates([ABBREVIATED, CANONICAL])
    assert len(candidates) == 1
    assert candidates[0]["name"] == CANONICAL
    assert catalog.candidates([ABBREVIATED])[0]["entity_id"] == candidates[0]["entity_id"]
    assert catalog.same_name(ABBREVIATED, CANONICAL)
    assert canonical_entity_name("Chùa (TP.Hồ Chí Minh)") == "Chùa (Thành phố Hồ Chí Minh)"
    assert len(catalog.candidates([CANONICAL, "Bảo tàng Lịch sử Thành phố Huế"])) == 2
    assert not catalog.same_name("Gác chuông Chùa A", "Lầu chuông Chùa A")
    assert not catalog.same_name("Chùa A", "Chùa A (Huế)")
    assert entity_name_key("ATP Palace") != entity_name_key("A Thành phố Palace")


def test_catalog_city_spelling_aliases_and_locality_ambiguity_remain_safe(tmp_path):
    path = tmp_path / "catalog.json"
    path.write_text(
        json.dumps(
            {
                "entities": [
                    {"entity_id": "museum", "name": CANONICAL},
                    {"entity_id": "site-a", "name": "Đình A", "localities": ["TP. Huế"]},
                    {"entity_id": "site-b", "name": "Đình A", "localities": ["Hà Nội"]},
                ]
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    catalog = EntityCatalog(path)
    assert catalog.resolve(ABBREVIATED) == "museum"
    assert catalog.resolve("Đình A") is None
    assert catalog.resolve("Đình A (Thành phố Huế)") == "site-a"
    assert catalog.resolve("Đình A (Hà Nội)") == "site-b"
    assert not catalog.same_name("Đình A (TP. Huế)", "Đình A (Hà Nội)")


def test_visual_support_uses_same_candidate_id_for_city_alias(tmp_path):
    catalog = EntityCatalog(tmp_path / "missing.json")
    candidates = catalog.candidates([ABBREVIATED, CANONICAL])
    evidence = [
        {"kind": "visual", "evidence_id": "image-a"},
        {"kind": "visual", "evidence_id": "image-b"},
    ]
    findings = VisualFindings.model_validate(
        {
            "candidate_support": [
                {
                    "name": ABBREVIATED,
                    "basis": "distinctive_configuration",
                    "observation_indices": [0, 1],
                }
            ]
        }
    )
    support = candidate_support(findings, evidence, catalog)
    result = check_recognition(
        RecognitionAssessment(
            status="probable",
            entity_id=candidates[0]["entity_id"],
            evidence_ids=["image-a", "image-b"],
        ),
        candidates,
        support,
        evidence,
        RecognitionPolicy(),
        identity_resolved=True,
    )
    assert result["status"] == "probable" and result["gate_errors"] == []


def test_passage_city_alias_matching_preserves_original_quote_and_locator():
    text = CANONICAL + "\nNguồn ghi các hiện vật được trưng bày trong bảo tàng."
    snippet, locator = relevant_passage(text, "Hiện vật nào?", 3200, required_terms=[ABBREVIATED])
    assert snippet == text
    assert locator == f"chars:0:{len(text)}"
    assert mentions(text, [ABBREVIATED])
    assert not mentions("Bảo tàng Lịch sử Thành phố Huế", [ABBREVIATED])


def test_source_binding_and_search_queries_share_canonical_city_name(tmp_path):
    catalog = EntityCatalog(tmp_path / "missing.json")
    candidate = catalog.candidates([ABBREVIATED])[0]
    text = CANONICAL + " có bộ sưu tập hiện vật."
    assert catalog.source_entity([candidate], text) == candidate["entity_id"]
    plan = retrieval_plan(ABBREVIATED, "Lịch sử bảo tàng?", RetrievalPolicy(), catalog)
    assert plan["subject"] == CANONICAL
    assert all("TP." not in query for query in plan["queries"])


def test_search_accepts_canonical_page_for_abbreviated_subject(monkeypatch, tmp_path):
    engine = HeritageSearchEngine(policy=RetrievalPolicy(corpus_path=str(tmp_path / "missing")))
    text = CANONICAL + " giới thiệu các hiện vật được trưng bày."

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"query": {"search": [{"title": CANONICAL}]}}

    monkeypatch.setattr(engine, "_get", lambda *args, **kwargs: Response())
    monkeypatch.setattr(
        engine,
        "_wikipedia_pages",
        lambda *args: iter(
            [{"title": CANONICAL, "extract": text, "fullurl": "https://vi.wikipedia.org/wiki/Test"}]
        ),
    )
    records = engine.search_wikipedia(ABBREVIATED, entity_terms=[ABBREVIATED])
    assert records and records[0]["snippet"] == text
