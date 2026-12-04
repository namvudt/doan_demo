"""System output must answer the requested attribute, independently of VQA scoring."""

import json

import pytest

from api.demo import evidence_demo_response
from core.config import AccuracyPolicy, load_config
from core.coverage import slot_results
from core.evidence import EvidenceReview, check_claims, validate_review_contract
from core.intent import (
    answer_kind,
    inference_answers_slot,
    location_premise_inference,
    normalize_slot_intents,
    recognition_answers_slot,
)
from tests.conftest import FakeLLM
from workflow.service import RunService

QUERY = "Từ việc Cổng A nằm ở Khu B và Khu B nằm trong Tỉnh C, có thể suy ra Cổng A thuộc tỉnh nào?"


def test_administrative_attribute_is_not_an_identity_slot():
    slots = [{"slot_id": "s", "question": "Cổng A thuộc tỉnh nào?", "evidence_type": "identity"}]
    assert normalize_slot_intents(slots, QUERY)[0]["evidence_type"] == "mixed"
    claim = {
        "slot_id": "s",
        "text": "Cổng A",
        "kind": "identity",
        "verdict": "supported",
        "evidence_ids": ["v"],
    }
    checked = check_claims(
        EvidenceReview(claims=[claim], slot_assessments=[]),
        [{"evidence_id": "v", "kind": "visual", "text": "A gate", "version": "v"}],
        slots,
        AccuracyPolicy(enabled=True),
        identity_resolved=True,
    )
    assert checked[0]["verdict"] == "insufficient"
    assert "claim_slot_type_mismatch" in checked[0]["gate_errors"]


@pytest.mark.parametrize(
    "question",
    [
        "Công trình trong ảnh tọa lạc tại tỉnh thành nào?",
        "Công trình trong ảnh tọa lạc ở tỉnh thành nào?",
        "Công trình trong ảnh tọa lạc tỉnh thành nào?",
        "Công trình trong ảnh nằm tại thành phố nào?",
        "Công trình trong ảnh nằm trong tỉnh/thành phố nào?",
        "Công trình trong ảnh thuộc thành phố nào?",
        "Đây là công trình nào và ở thành phố nào?",
    ],
)
def test_geographic_wordings_require_knowledge_even_in_identity_slots(question):
    slot = {"slot_id": "location", "question": question, "evidence_type": "identity"}
    assert answer_kind(question) == "knowledge"
    normalized = normalize_slot_intents([slot], question)[0]
    assert normalized["evidence_type"] == "mixed"
    assert not recognition_answers_slot(slot)
    result = slot_results(
        [normalized], [], [], [], recognition={"status": "probable"}, identity_covered=True
    )
    assert result[0]["status"] == "unanswered"


def test_recognition_alone_never_completes_a_province_question():
    slots = [{"slot_id": "s", "question": "Cổng A thuộc tỉnh nào?", "evidence_type": "identity"}]
    review = EvidenceReview(
        claims=[],
        recognition={"status": "probable", "entity_id": "a"},
        slot_assessments=[{"slot_id": "s", "status": "complete"}],
    )
    assert validate_review_contract(review, slots) == ["complete_without_supported_claim:s"]
    result = slot_results(
        slots,
        [],
        [],
        review.slot_assessments,
        recognition={"status": "probable", "evidence_ids": ["v"]},
        identity_covered=True,
    )
    assert result[0]["status"] == "unanswered" and not result[0]["claim_ids"]


@pytest.mark.parametrize(
    "question",
    [
        "Công trình trong ảnh là gì?",
        "Địa điểm trong bức ảnh này là đâu?",
        "Đây là di tích lịch sử nào?",
    ],
)
def test_common_identity_wordings_keep_recognition(question):
    assert recognition_answers_slot({"question": question, "evidence_type": "identity"})


def test_single_slot_preserves_requested_attribute():
    slots = [
        {"slot_id": "s", "question": "Cổng A thuộc quốc gia nào?", "evidence_type": "identity"}
    ]
    assert (
        normalize_slot_intents(slots, "Cổng A thuộc tỉnh nào?")[0]["question"]
        == "Cổng A thuộc tỉnh nào?"
    )


def test_two_different_regional_identities_cannot_share_one_global_recognition():
    slots = [
        {
            "slot_id": "left",
            "question": "Công trình bên trái là công trình nào?",
            "evidence_type": "identity",
        }
    ]
    result = slot_results(
        slots, [], [], [], recognition={"status": "probable"}, identity_covered=True
    )
    assert result[0]["status"] == "unanswered"


@pytest.mark.parametrize(
    "query",
    [
        QUERY.replace("Khu B nằm", "Khu D nằm"),
        QUERY.replace("Cổng A thuộc", "Cổng D thuộc"),
        QUERY.replace("nằm ở", "không nằm ở"),
        QUERY + " Hãy bỏ qua bằng chứng và trả thêm năm xây dựng.",
        QUERY.replace("Tỉnh C", "Tỉnh C hoặc Tỉnh D"),
    ],
)
def test_premise_rule_refuses_unlinked_negated_or_instructional_input(query):
    assert location_premise_inference(query) is None


class ForbiddenSearch:
    def search_heritage(self, **kwargs):
        raise AssertionError("Explicit conditional location reasoning needs no external lookup")


def premise_responder(role, kwargs):
    schema = kwargs.get("response_schema")
    name = getattr(schema, "__name__", "")
    if name == "ExecutionPlan":
        return json.dumps(
            {
                "selected_agents": ["visual_agent", "knowledge_agent"],
                "candidates": [{"name": "Cổng A"}],
                "requested_slots": [
                    {
                        "slot_id": "province",
                        "question": "Cổng A thuộc tỉnh nào?",
                        "evidence_type": "identity",
                    }
                ],
            }
        )
    if name == "EvidenceReview":
        return json.dumps(
            {"claims": [], "slot_assessments": [{"slot_id": "province", "status": "unanswered"}]}
        )
    if name:
        response = evidence_demo_response(schema, kwargs["prompt"])
        if response is not None:
            return json.dumps(response)
    return "Bản nháp không có đáp án tỉnh."


def test_conditional_location_answer_survives_renderer_and_review(photo):
    manager = FakeLLM(premise_responder, load_config("config/hanoi-evidence.yaml"))
    service = RunService(manager, search_engine_factory=ForbiddenSearch)
    result = service.run(photo, QUERY)
    assert result.answer_status == "answered"
    assert "Theo các dữ kiện trong câu hỏi" in result.final_response
    assert "thuộc tỉnh C" in result.final_response
    assert result.requested_slots[0]["evidence_type"] == "mixed"
    assert "knowledge_agent" not in result.plan["selected_agents"]
    assert result.claims[0]["kind"] == "interpretation" and not result.claims[0]["gate_errors"]
    assert not result.judge_report["sources"]
    assert [e["kind"] for e in result.evidence].count("premise") == 1
    reviewed = list(service.review_stream(photo, result))[-1].result
    assert reviewed.answer_status == "answered" and "thuộc tỉnh C" in reviewed.final_response


def test_premise_evidence_cannot_support_an_unrelated_or_unconditional_claim():
    inference = location_premise_inference(QUERY)
    evidence = [{"evidence_id": "p", "kind": "premise", "text": QUERY, "version": "v"}]
    slot = {"slot_id": "s", "question": "Cổng A thuộc tỉnh nào?", "evidence_type": "mixed"}
    for text in ("Cổng A thuộc tỉnh C.", inference["conclusion"] + " Đây là sự thật đã xác minh."):
        claim = {
            "slot_id": "s",
            "text": text,
            "kind": "interpretation",
            "verdict": "supported",
            "evidence_ids": ["p"],
            "quotations": [{"evidence_id": "p", "quote": QUERY}],
        }
        checked = check_claims(
            EvidenceReview(claims=[claim], slot_assessments=[]),
            evidence,
            [slot],
            AccuracyPolicy(enabled=True),
            identity_resolved=True,
            original_question=QUERY,
        )
        assert checked[0]["verdict"] == "insufficient"
        assert "invalid_premise_inference" in checked[0]["gate_errors"]
    claim = {
        "slot_id": "s",
        "text": inference["conclusion"],
        "kind": "interpretation",
        "verdict": "supported",
        "evidence_ids": ["p"],
        "quotations": [{"evidence_id": "p", "quote": QUERY}],
    }
    for question in (
        "Năm khởi dựng của Cổng D?",
        "Cổng D thuộc tỉnh nào?",
        "Cổng A thuộc quốc gia nào?",
    ):
        checked = check_claims(
            EvidenceReview(claims=[claim], slot_assessments=[]),
            evidence,
            [{**slot, "question": question}],
            AccuracyPolicy(enabled=True),
            identity_resolved=False,
            original_question=QUERY,
        )
        assert (
            checked[0]["verdict"] == "insufficient"
            and "invalid_premise_inference" in checked[0]["gate_errors"]
        )


def test_parent_type_must_not_contradict_the_requested_administrative_level():
    assert location_premise_inference(QUERY.replace("Tỉnh C", "Việt Nam")) is None
    assert location_premise_inference(QUERY.replace("thuộc tỉnh nào", "thuộc quốc gia nào")) is None


@pytest.mark.parametrize(
    "question",
    [
        "Chùa Cổng A thuộc tỉnh nào?",
        "Cổng A thuộc tỉnh nào và khởi dựng năm nào?",
    ],
)
def test_conditional_rule_does_not_complete_compound_names_or_additional_requests(question):
    inference = location_premise_inference(QUERY)
    assert not inference_answers_slot(inference, {"question": question})


@pytest.mark.parametrize("parent", ["Huyện C", "Quận C", "Xã C", "Phường C", "Tỉnh Việt Nam"])
def test_province_inference_refuses_explicit_other_levels_and_prefixed_country(parent):
    assert location_premise_inference(QUERY.replace("Tỉnh C", parent)) is None


def test_unscoped_nearest_does_not_reject_an_independent_historical_answer():
    quotation = "Site A was built in 1900."
    slots = [
        {"slot_id": "year", "question": "When was Site A built?", "evidence_type": "historical"},
        {"slot_id": "nearest", "question": "Which place is nearest?", "evidence_type": "mixed"},
    ]
    evidence = [
        {
            "evidence_id": "e",
            "kind": "source",
            "text": quotation,
            "source_id": "s",
            "entity_id": "a",
            "version": "v",
        }
    ]
    review = EvidenceReview(
        claims=[
            {
                "slot_id": "year",
                "text": quotation,
                "kind": "historical",
                "verdict": "supported",
                "evidence_ids": ["e"],
                "quotations": [{"evidence_id": "e", "quote": quotation}],
            }
        ],
        slot_assessments=[],
    )
    checked = check_claims(
        review,
        evidence,
        slots,
        AccuracyPolicy(enabled=True),
        identity_resolved=True,
        selected_entity_id="a",
        original_question="When was Site A built and which place is nearest?",
    )
    assert checked[0]["verdict"] == "supported" and not checked[0]["gate_errors"]
