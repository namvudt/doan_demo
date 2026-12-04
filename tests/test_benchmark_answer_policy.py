"""The benchmark may guess; evidence verdicts and ordinary interaction may not change."""

import json

import pytest
from pydantic import ValidationError

from core.benchmark_answers import (
    BENCHMARK_SHORT_ANSWER_INSTRUCTION,
    classify_benchmark_answer,
)
from core.config import AppConfig, BenchmarkAnswerPolicy, load_config
from core.gateway import BudgetExceeded
from tests.conftest import FakeLLM
from tests.test_recognition import NoSources, recognition_response
from tests.test_scope_workflow import ScopeSearch, scope_responder
from workflow.service import RunCancelled, RunService


def config(*, enabled=True, context_chars=12000):
    original = load_config("config/hanoi-evidence.yaml")
    return original.model_copy(
        update={
            "benchmark_answer": BenchmarkAnswerPolicy(
                enabled=enabled, max_context_chars=context_chars
            )
        }
    )


def responder(base=None, *, answer="Địa điểm thử nghiệm X", error=None):
    base = base or recognition_response(rivals=True)

    def respond(role, kwargs):
        if kwargs.get("system_instruction") == BENCHMARK_SHORT_ANSWER_INSTRUCTION:
            if error:
                raise error
            return answer
        return base(role, kwargs)

    return respond


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        ("Chùa Một Cột", "answer"),
        ("Không", "answer"),
        ("Ba", "answer"),
        ("  ", "empty"),
        (None, "empty"),
        ("Chưa đủ thông tin để xác định.", "refusal"),
        ("Bạn có thể cung cấp tên địa điểm không?", "refusal"),
        ("Cannot determine the building.", "refusal"),
        ("Please upload another image.", "refusal"),
        ("Không rõ.", "refusal"),
        ("Không xác định", "refusal"),
        ("Cần xác nhận", "refusal"),
        ("Unknown", "refusal"),
        ("N/A", "refusal"),
    ],
)
def test_actual_refusals_are_not_misreported_as_answers(answer, expected):
    assert classify_benchmark_answer(answer) == expected


def test_config_role_is_validated_and_new_feature_defaults_off():
    assert not AppConfig().benchmark_answer.enabled
    with pytest.raises(ValidationError, match="Benchmark answer role"):
        AppConfig.model_validate({"benchmark_answer": {"enabled": True, "role": "unknown"}})


@pytest.mark.parametrize("enabled,benchmark", [(False, True), (True, False)])
def test_profile_and_benchmark_execution_must_both_opt_in(photo, enabled, benchmark):
    manager = FakeLLM(responder(), config(enabled=enabled))
    result = RunService(manager, benchmark=benchmark, search_engine_factory=NoSources).run(
        photo, "Đây là công trình nào?"
    )
    assert result.answer_status == "needs_clarification"
    assert result.clarification is not None
    assert "benchmark_answer" not in result.judge_report
    assert not any(
        call.get("system_instruction") == BENCHMARK_SHORT_ANSWER_INSTRUCTION
        for call in manager.history
    )


def test_forced_guess_keeps_ambiguous_identity_and_grounded_diagnostics(photo):
    manager = FakeLLM(responder(), config())
    result = RunService(manager, benchmark=True, search_engine_factory=NoSources).run(
        photo, "Đây là công trình nào?"
    )
    assert result.final_response == "Địa điểm thử nghiệm X"
    assert result.answer_status == "benchmark_answered"
    assert result.status == "unverified" and result.clarification is None
    assert result.plan["execution_mode"] == "forced_answer"
    assert result.recognition.status == "ambiguous"
    assert not any("Địa điểm thử nghiệm X" in claim["text"] for claim in result.claims)
    details = result.judge_report["benchmark_answer"]
    assert details["verified"] is False
    assert details["grounded_answer_status"] == "needs_clarification"
    assert details["grounded_clarification"]
    assert details["grounded_report"]["final_response"] == details["grounded_final_response"]
    assert result.judge_report["sources"] == []
    assert result.judge_report["cited_source_ids"] == []
    assert result.events[-1].node == "benchmark_answer"
    assert len(result.calls) == len(manager.history)
    answer_calls = [
        call
        for call in manager.history
        if call.get("system_instruction") == BENCHMARK_SHORT_ANSWER_INSTRUCTION
    ]
    assert len(answer_calls) == 1
    prompt = json.loads(answer_calls[0]["prompt"])
    assert prompt["question"] == result.query
    assert answer_calls[0]["image"] is not None
    assert "accepted_answers" not in prompt
    assert "upstream_reference" not in prompt
    assert "case_id" not in prompt


def test_missing_nearest_scope_stays_unanswered_in_evidence_but_produces_candidate(photo):
    search = ScopeSearch()
    manager = FakeLLM(responder(scope_responder, answer="Đỏ; Địa điểm B"), config())
    result = RunService(manager, benchmark=True, search_engine_factory=lambda: search).run(
        photo, "Mái có màu gì và trong số các điểm được liệt kê, nơi nào gần nhất?"
    )
    assert result.answer_status == "benchmark_answered" and result.clarification is None
    assert result.final_response == "Đỏ; Địa điểm B"
    nearest = next(slot for slot in result.slot_results if slot.slot_id == "nearest")
    assert nearest.status == "unanswered" and "nearest_scope_required" in nearest.reason_codes
    assert search.calls == []
    assert all(
        claim["verdict"] != "supported" for claim in result.claims if claim["slot_id"] == "nearest"
    )


def test_context_is_bounded_without_exposing_plan_metadata(photo):
    base = recognition_response(rivals=True)

    def respond(role, kwargs):
        value = base(role, kwargs)
        if getattr(kwargs.get("response_schema"), "__name__", "") == "ExecutionPlan":
            plan = json.loads(value)
            plan["plan_reasoning"] = "private-evaluation-label-not-model-input"
            return json.dumps(plan)
        if kwargs.get("system_instruction") == BENCHMARK_SHORT_ANSWER_INSTRUCTION:
            payload = json.loads(kwargs["prompt"])
            assert len(payload["context_excerpt"]) <= 1000
            assert "private-evaluation-label-not-model-input" not in kwargs["prompt"]
            return "Địa điểm X"
        return value

    result = RunService(
        FakeLLM(respond, config(context_chars=1000)),
        benchmark=True,
        search_engine_factory=NoSources,
    ).run(photo, "Đây là công trình nào?")
    assert result.answer_status == "benchmark_answered"
    assert result.judge_report["benchmark_answer"]["context_truncated"]


def test_model_refusal_is_preserved_and_classified_instead_of_fabricating_answer(photo):
    result = RunService(
        FakeLLM(responder(answer="Chưa đủ thông tin để xác định."), config()),
        benchmark=True,
        search_engine_factory=NoSources,
    ).run(photo, "Đây là công trình nào?")
    assert result.answer_status == "benchmark_refused" and result.status == "unverified"
    assert result.final_response == "Chưa đủ thông tin để xác định."
    assert result.clarification is None


@pytest.mark.parametrize("error", [TimeoutError(), BudgetExceeded("budget")])
def test_final_call_failure_is_technical_and_never_becomes_a_fake_answer(photo, error):
    manager = FakeLLM(responder(error=error), config())
    result = RunService(manager, benchmark=True, search_engine_factory=NoSources).run(
        photo, "Đây là công trình nào?"
    )
    assert result.status == "failed" and result.answer_status == "verification_unavailable"
    assert result.final_response is None and result.clarification is None
    assert result.errors[-1]["node"] == "benchmark_answer"
    assert result.judge_report["benchmark_answer"]["grounded_clarification"]
    assert (
        sum(
            c.get("system_instruction") == BENCHMARK_SHORT_ANSWER_INSTRUCTION
            for c in manager.history
        )
        == 1
    )


def test_upstream_failure_is_not_concealed_by_an_extra_guess(photo):
    def respond(role, kwargs):
        if getattr(kwargs.get("response_schema"), "__name__", "") == "ExecutionPlan":
            raise TimeoutError()
        return "should not be called"

    manager = FakeLLM(respond, config())
    result = RunService(manager, benchmark=True, search_engine_factory=NoSources).run(
        photo, "Đây là công trình nào?"
    )
    assert result.status == "failed"
    assert result.judge_report["benchmark_answer"]["skipped"] == "upstream_failure"
    assert not any(
        c.get("system_instruction") == BENCHMARK_SHORT_ANSWER_INSTRUCTION for c in manager.history
    )


def test_cancellation_from_final_stage_propagates(photo):
    manager = FakeLLM(responder(error=RunCancelled()), config())
    with pytest.raises(RunCancelled):
        RunService(manager, benchmark=True, search_engine_factory=NoSources).run(
            photo, "Đây là công trình nào?"
        )
