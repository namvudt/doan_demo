from copy import deepcopy

import pytest

from core.benchmark_answers import (
    BENCHMARK_COMPLETE_ANSWER_INSTRUCTION,
    benchmark_instruction,
    checked_answer_text,
    grounded_benchmark_answer,
)
from core.config import BenchmarkAnswerPolicy, load_config
from core.evidence import RecognitionResult
from core.schemas import RunResult
from tests.conftest import FakeLLM
from tests.test_recognition import NoSources, recognition_response
from workflow.service import RunService


def result(*, status="answered", kind="visual", text="Cổng có màu vàng.", value="vàng"):
    return RunResult(
        run_id="synthetic",
        fingerprint="synthetic",
        query="Cổng màu gì?",
        audience="tourist",
        status="reviewed",
        answer_status=status,
        duration=1,
        requested_slots=[{"slot_id": "s", "question": "Cổng màu gì?", "evidence_type": "visual"}],
        slot_results=[
            {
                "slot_id": "s",
                "question": "Cổng màu gì?",
                "evidence_type": "visual",
                "status": "answered" if status == "answered" else status,
                "claim_ids": ["c"],
            }
        ],
        claims=[
            {
                "claim_id": "c",
                "slot_id": "s",
                "text": text,
                "answer_text": value,
                "kind": kind,
                "verdict": "supported",
                "evidence_ids": ["v"],
                "gate_errors": [],
            }
        ],
        final_response="- Cổng có màu vàng. [source]",
    )


@pytest.mark.parametrize(
    ("text", "value", "question", "expected"),
    [
        ("Cổng có màu vàng.", "vàng", "Cổng màu gì?", "vàng"),
        ("Cổng có màu vàng.", "Cổng", "Cổng màu gì?", "Cổng có màu vàng."),
        ("Cổng có màu vàng.", "đỏ", "Cổng màu gì?", "Cổng có màu vàng."),
        ("Có 3 cổng vòm.", "3", "Có bao nhiêu cổng vòm?", "3"),
        ("Có khoảng 3 cổng vòm.", "3", "Có bao nhiêu cổng vòm?", "Có khoảng 3 cổng vòm."),
        ("Biển ghi chữ Đền Mẫu.", "Đền Mẫu", "Biển ghi tên gì?", "Đền Mẫu"),
        ("Tường màu vàng và mái đỏ.", "vàng", "Màu tường và mái?", "Tường màu vàng và mái đỏ."),
        ("Có thể là màu vàng.", "vàng", "Cổng màu gì?", "Có thể là màu vàng."),
        ("Nếu đủ sáng, tường màu vàng.", "vàng", "Tường màu gì?", "Nếu đủ sáng, tường màu vàng."),
    ],
)
def test_scalar_projection_cannot_invent_or_drop_conditions(text, value, question, expected):
    assert (
        checked_answer_text({"text": text, "answer_text": value, "kind": "visual"}, question)
        == expected
    )


def test_long_explanations_are_not_shortened_or_truncated():
    text = "Cây giữ đất và tạo bóng mát. " * 30
    claim = {"text": text, "answer_text": "bóng mát", "kind": "visual"}
    assert checked_answer_text(claim, "Giải thích vai trò của cây?") == text.strip()


@pytest.mark.parametrize("status", ["unanswered", "unsupported", "conflicted"])
def test_unanswered_and_conflicted_slots_never_get_projected_values(status):
    value = result(status=status)
    assert grounded_benchmark_answer(value) == (None, [])


def test_projection_preserves_report_status_and_claims():
    value = result()
    before = deepcopy(value.model_dump())
    assert grounded_benchmark_answer(value) == ("vàng", ["c"])
    assert value.model_dump() == before
    value.claims[0]["gate_errors"] = ["image_evidence_required"]
    assert grounded_benchmark_answer(value) == (None, [])


def test_conditional_identity_is_kept_for_historical_claim():
    value = result(kind="historical", text="Đền nằm ở Tỉnh A.", value="Tỉnh A")
    value.recognition = RecognitionResult(status="probable", name="Đền Mẫu")
    assert grounded_benchmark_answer(value)[0] == "Nếu công trình là Đền Mẫu: Đền nằm ở Tỉnh A."


def test_v2_instruction_supports_complete_answers_without_guesses():
    policy = BenchmarkAnswerPolicy(output_contract="minimal_complete_v2")
    assert benchmark_instruction(policy) == BENCHMARK_COMPLETE_ANSWER_INSTRUCTION
    assert "complete sentences" in benchmark_instruction(policy)
    assert "do not guess" in benchmark_instruction(policy)


def test_grounded_mode_never_calls_forced_answer_or_hides_missing_identity(photo):
    original = load_config("config/hanoi-evidence.yaml")
    config = original.model_copy(
        update={
            "benchmark_answer": BenchmarkAnswerPolicy(
                enabled=True,
                mode="grounded",
                output_contract="minimal_complete_v2",
            )
        }
    )
    manager = FakeLLM(recognition_response(rivals=True), config)
    value = RunService(manager, benchmark=True, search_engine_factory=NoSources).run(
        photo,
        "Đây là công trình nào?",
    )
    assert value.answer_status == "needs_clarification"
    assert value.clarification
    assert value.final_response is None
    assert value.judge_report["benchmark_projection"]["adds_model_call"] is False
    assert not any(
        call.get("system_instruction") == BENCHMARK_COMPLETE_ANSWER_INSTRUCTION
        for call in manager.history
    )


def test_grounded_projection_is_benchmark_only(photo):
    original = load_config("config/hanoi-evidence.yaml")
    config = original.model_copy(
        update={
            "benchmark_answer": BenchmarkAnswerPolicy(
                enabled=True,
                mode="grounded",
                output_contract="minimal_complete_v2",
            )
        }
    )
    manager = FakeLLM(recognition_response(rivals=True), config)
    value = RunService(manager, benchmark=False, search_engine_factory=NoSources).run(
        photo,
        "Đây là công trình nào?",
    )
    assert value.answer_status == "needs_clarification"
    assert value.final_response
    assert "benchmark_projection" not in value.judge_report
