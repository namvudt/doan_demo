"""Missing comparison sets must not buy retrieval or repetitive model reviews."""

import json

import pytest

from core.config import QuestionPolicy, load_config
from core.questions import effective_relation_question, is_nearest_query, nearest_scope_missing
from tests.conftest import FakeLLM
from tests.test_grounded_workflow import responder
from workflow.service import RunService


@pytest.mark.parametrize(
    "query",
    [
        "Trong số các điểm đến được liệt kê, nơi nào ở gần công trình trong ảnh nhất?",
        "Trong số các địa điểm được biết đến, nơi nào ở gần địa danh này nhất?",
        "Which is closest among the listed monuments?",
        "Which listed site is nearest?",
        "Nơi nào gần nhất trong bán kính 0 km?",
        "Nơi nào gần nhất trong phạm vi khu vực này?",
        "Nơi nào gần nhất trong số A?",
        "Nơi nào gần nhất trong số A và A?",
        "Trong số các ngôi chùa và di tích đã biết, nơi nào gần nhất?",
    ],
)
def test_empty_deictic_and_single_choice_frames_do_not_define_a_comparison_set(query):
    assert nearest_scope_missing(query, QuestionPolicy())


@pytest.mark.parametrize(
    "query",
    [
        "Trong số A và B, nơi nào gần cổng nhất?",
        "Trong số A, B, C, nơi nào gần cổng nhất?",
        "Nơi nào gần nhất trong phạm vi Hà Nội?",
        "Nơi nào gần nhất trong bán kính 0,5 km?",
        "Which site is closest among Site A and Site B?",
        "Which site is nearest within 200 m?",
    ],
)
def test_named_lists_and_positive_bounded_areas_are_scope(query):
    assert not nearest_scope_missing(query, QuestionPolicy())


@pytest.mark.parametrize(
    "query",
    [
        "Địa điểm lân cận nhất thuộc tỉnh hoặc thành phố nào?",
        "Địa điểm lân cận nhất với nơi trong ảnh được xếp vào loại hình nào?",
    ],
)
def test_nearest_paraphrases_are_recognized(query):
    assert is_nearest_query(query, QuestionPolicy())
    assert nearest_scope_missing(query, QuestionPolicy())


def test_marker_only_continuation_cannot_replace_missing_context():
    query = "Nơi nào gần công trình nhất?"
    policy = QuestionPolicy()
    assert (
        effective_relation_question(
            query, {"answer": "Trong số các địa điểm được biết đến"}, policy
        )
        == query
    )
    effective = effective_relation_question(
        query, {"answer": "Trong số Địa điểm A và Địa điểm B"}, policy
    )
    assert not nearest_scope_missing(effective, policy)


class ScopeSearch:
    def __init__(self):
        self.calls = []

    def search_heritage(self, monument_hint, query):
        self.calls.append((monument_hint, query))
        return {
            "status": "empty",
            "error": None,
            "sources": [],
            "navigation_links": [],
            "context_text": "",
        }


def scope_responder(role, kwargs):
    schema = getattr(kwargs.get("response_schema"), "__name__", "")
    if schema == "ExecutionPlan":
        return json.dumps(
            {
                "selected_agents": ["visual_agent", "knowledge_agent"],
                "identified_monument": "Site A",
                "candidates": [{"name": "Site A"}],
                "requested_slots": [
                    {"slot_id": "color", "question": "Mái có màu gì?", "evidence_type": "visual"},
                    {
                        "slot_id": "nearest",
                        "question": "Trong số các điểm được liệt kê, nơi nào gần nhất?",
                        "evidence_type": "mixed",
                    },
                ],
            }
        )
    if schema == "VisualFindings":
        return json.dumps(
            {
                "observations": [
                    {"text": "SYNTHETIC: mái màu đỏ", "box": [0.1, 0.1, 0.8, 0.3]},
                    {"text": "SYNTHETIC: tháp cạnh cổng", "box": [0.1, 0.3, 0.5, 0.9]},
                ],
                "candidates": ["Site A"],
                "candidate_support": [
                    {
                        "name": "Site A",
                        "observation_indices": [0, 1],
                        "basis": "distinctive_configuration",
                    }
                ],
                "readability": "adequate",
            }
        )
    if schema == "EvidenceReview":
        payload = json.loads(kwargs["prompt"])
        visual = next(e for e in payload["evidence"] if e["kind"] == "visual")
        return json.dumps(
            {
                "claims": [
                    {
                        "slot_id": "color",
                        "text": "Mái có màu đỏ.",
                        "kind": "visual",
                        "verdict": "supported",
                        "evidence_ids": [visual["evidence_id"]],
                    },
                    {
                        "slot_id": "nearest",
                        "text": "Chưa có danh sách để so sánh.",
                        "kind": "interpretation",
                        "verdict": "insufficient",
                        "evidence_ids": [],
                    },
                ],
                "slot_assessments": [
                    {"slot_id": "color", "status": "complete", "missing_information": []},
                    {
                        "slot_id": "nearest",
                        "status": "unanswered",
                        "missing_information": ["Danh sách địa điểm cần so sánh"],
                    },
                ],
            }
        )
    return "SYNTHETIC: mái đỏ; chưa có danh sách để so sánh."


def test_missing_scope_skips_retrieval_and_recovery_but_keeps_supported_visual_answer(photo):
    search = ScopeSearch()
    llm = FakeLLM(scope_responder, load_config("config/hanoi-evidence.yaml"))
    result = RunService(llm, search_engine_factory=lambda: search).run(
        photo, "Mái có màu gì và trong số các điểm được liệt kê, nơi nào gần nhất?"
    )
    assert search.calls == []
    assert not any(c["agent_role"] == "knowledge" for c in result.calls)
    assert sum(c["agent_role"] == "judge" for c in result.calls) == 1
    assert result.answer_status == "needs_clarification"
    assert result.clarification["reason"] == "missing_evidence"
    assert "Mái có màu đỏ" in result.final_response
    assert result.node_metadata["knowledge"]["retrieval_diagnostics"]["http_requests"] == 0
    assert next(s for s in result.slot_results if s.slot_id == "color").status == "answered"


def test_missing_nearest_scope_does_not_suppress_independent_history_slots(photo):
    def respond(role, kwargs):
        answer = scope_responder(role, kwargs)
        if getattr(kwargs.get("response_schema"), "__name__", "") == "ExecutionPlan":
            data = json.loads(answer)
            data["requested_slots"].append(
                {
                    "slot_id": "year",
                    "question": "Công trình khởi dựng khi nào?",
                    "evidence_type": "historical",
                }
            )
            return json.dumps(data)
        if getattr(kwargs.get("response_schema"), "__name__", "") == "EvidenceReview":
            data = json.loads(answer)
            data["slot_assessments"].append(
                {
                    "slot_id": "year",
                    "status": "unanswered",
                    "missing_information": ["Nguồn khởi dựng"],
                }
            )
            return json.dumps(data)
        return answer

    search = ScopeSearch()
    result = RunService(
        FakeLLM(respond, load_config("config/hanoi-evidence.yaml")),
        search_engine_factory=lambda: search,
    ).run(
        photo, "Mái màu gì, khởi dựng khi nào và trong số các điểm được liệt kê, nơi nào gần nhất?"
    )
    assert search.calls
    assert all("khởi dựng" in query and "gần nhất" not in query for _, query in search.calls)
    assert result.answer_status == "needs_clarification"


@pytest.mark.parametrize("relevant", [False, True])
def test_recovery_reviews_again_only_when_new_source_covers_requested_relation(photo, relevant):
    class RecoverySearch(ScopeSearch):
        def search_heritage(self, monument_hint, query):
            self.calls.append((monument_hint, query))
            if len(self.calls) == 1:
                return {"status": "empty", "error": None, "sources": [], "context_text": ""}
            text = (
                f"{monument_hint} thuộc quốc gia Ví Dụ."
                if relevant
                else f"{monument_hint} là một địa điểm tham quan với sân rộng."
            )
            return {
                "status": "success",
                "error": None,
                "context_text": text,
                "sources": [
                    {
                        "source_id": "synthetic-recovery",
                        "title": monument_hint,
                        "snippet": text,
                        "url": "https://example.org/synthetic",
                        "type": "web",
                    }
                ],
            }

    search = RecoverySearch()
    result = RunService(
        FakeLLM(responder(broken="never"), load_config("config/hanoi-evidence.yaml")),
        search_engine_factory=lambda: search,
    ).run(photo, "Mẫu thuộc quốc gia nào?")
    assert len(search.calls) == 2
    assert sum(call["agent_role"] == "judge" for call in result.calls) == (2 if relevant else 1)
    if relevant:
        assert result.answer_status == "answered"
        assert result.node_metadata["judge"]["recovery_rounds"] == 1
    else:
        assert result.answer_status == "insufficient_evidence"
        assert result.node_metadata["judge"]["recovery_skipped"] == "no_relevant_new_evidence"
