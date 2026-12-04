from io import BytesIO

import pytest
from PIL import Image

from core.config import AppConfig
from core.direct_vqa import DirectVQAService
from core.evaluation_runtime import EvaluationPolicy, PacedLLMManager
from core.gateway import LLMManager
from core.images import fingerprint, validate_image
from core.model_errors import TruncatedModelResponse
from core.schemas import RunResult
from tests.test_evaluation_runtime import gate


def image_bytes():
    stream = BytesIO()
    Image.new("RGB", (40, 30), "white").save(stream, format="PNG")
    return stream.getvalue()


def manager(monkeypatch, *, answer="White.", error=None):
    config = AppConfig.model_validate(
        {
            "providers": {"gemini": {"model": "synthetic-vlm", "api_key_env": "GEMINI_API_KEY"}},
            "budget": {"transient_retries": 0, "truncation_retries": 0},
        }
    )
    llm = PacedLLMManager(gate=gate(), config=config, credentials={"GEMINI_API_KEY": "synthetic"})
    inputs, closed = [], []
    monkeypatch.setattr(LLMManager, "_client", lambda *_: object())
    original_close = LLMManager.close

    def close(self):
        # Fake clients have no close; the test tracks scoped manager lifecycle.
        closed.append(self)
        self._clients.clear()
        original_close(self)

    def invoke(self, provider, client, model, prompt, instruction, image, *args, **kwargs):
        inputs.append((provider, model, prompt, instruction, image.size))
        if error:
            raise error
        return answer, {"total_token_count": 15}, "STOP"

    monkeypatch.setattr(LLMManager, "close", close)
    monkeypatch.setattr(LLMManager, "_provider_call", invoke)
    return llm, inputs, closed


def test_direct_calls_only_one_model_with_question_and_image(monkeypatch):
    llm, inputs, closed = manager(monkeypatch, answer="White.\n")
    content = image_bytes()
    result = DirectVQAService(llm).run(content, "  Which color?  ")
    assert isinstance(result, RunResult)
    assert result.status == "unverified" and result.answer_status == "benchmark_answered"
    assert result.final_response == result.draft_response == "White.\n"
    assert len(inputs) == 1 and inputs[0][1:3] == ("synthetic-vlm", "Which color?")
    assert inputs[0][4] == (40, 30)
    assert len(result.calls) == llm.gate.provider_calls == 1
    assert result.calls[0]["model_used"] == "synthetic-vlm"
    assert result.calls[0]["usage"]["total_token_count"] == 15
    assert result.plan == {"execution_mode": "direct", "model_role": "visual"}
    assert result.judge_report["verification_status"] == "not_performed"
    assert result.node_metadata["direct"]["status"] == "completed"
    assert result.node_metadata["direct"]["model_call_status"] == "success"
    assert not result.errors and not result.clarification
    assert not result.evidence and not result.claims and not result.requested_slots
    assert not result.tool_calls and not result.recognition
    assert result.fingerprint == fingerprint(
        validate_image(content, llm.config),
        "Which color?",
        "tourist",
        result.config_snapshot["config_hash"],
    )
    assert len(closed) == 1 and closed[0] is not llm
    assert not llm.calls


def test_direct_reuses_same_instruction_as_forced_benchmark(monkeypatch):
    from core.benchmark_answers import BENCHMARK_SHORT_ANSWER_INSTRUCTION

    llm, inputs, _ = manager(monkeypatch)
    DirectVQAService(llm).run(image_bytes(), "Question containing no reference metadata")
    assert inputs[0][3] == BENCHMARK_SHORT_ANSWER_INSTRUCTION


def test_refusal_is_preserved_without_fabricating_an_answer(monkeypatch):
    llm, _, _ = manager(monkeypatch, answer="I cannot answer from this image.")
    result = DirectVQAService(llm).run(image_bytes(), "Which landmark?")
    assert result.status == "unverified" and result.answer_status == "benchmark_refused"
    assert result.final_response == "I cannot answer from this image."
    assert not result.errors and result.clarification is None


def test_provider_error_keeps_usage_and_redacts_exception_body(monkeypatch):
    class ProviderError(Exception):
        code = 504

    llm, inputs, closed = manager(monkeypatch, error=ProviderError("private request synthetic-key"))
    result = DirectVQAService(llm).run(image_bytes(), "Which landmark?")
    assert result.status == "failed" and result.answer_status == "verification_unavailable"
    assert result.final_response is None and result.clarification is None
    assert len(inputs) == len(result.calls) == 1 and len(closed) == 1
    assert result.errors[0]["provider_status_code"] == 504
    assert result.events[-1].status == "failed"
    assert "private request" not in result.model_dump_json()


def test_truncated_response_is_diagnostic_only(monkeypatch):
    error = TruncatedModelResponse(
        usage={"total_token_count": 9}, finish_reason="MAX_TOKENS", text="Partial answer"
    )
    llm, _, _ = manager(monkeypatch, error=error)
    result = DirectVQAService(llm).run(image_bytes(), "Which landmark?")
    assert result.status == "failed" and result.final_response is None
    assert result.draft_response == "Partial answer"
    assert result.calls[0]["usage"]["total_token_count"] == 9


@pytest.mark.parametrize(
    "question,audience", [("", "tourist"), ("q" * 4001, "tourist"), ("q", "other")]
)
def test_invalid_input_never_calls_provider(monkeypatch, question, audience):
    llm, inputs, closed = manager(monkeypatch)
    with pytest.raises(ValueError):
        DirectVQAService(llm).run(image_bytes(), question, audience)
    assert not inputs and not closed and llm.gate.provider_calls == 0


def test_invalid_image_never_calls_provider(monkeypatch):
    llm, inputs, _ = manager(monkeypatch)
    with pytest.raises(ValueError):
        DirectVQAService(llm).run(b"not an image", "Question")
    assert not inputs and llm.gate.provider_calls == 0


def test_run_state_is_isolated_and_attempt_observer_forwarded(monkeypatch):
    llm, inputs, closed = manager(monkeypatch)
    observed = []
    service = DirectVQAService(llm, attempt_observer=observed.append)
    first = service.run(image_bytes(), "First question")
    second = service.run(image_bytes(), "Second question")
    assert first.run_id != second.run_id and first.fingerprint != second.fingerprint
    assert len(first.calls) == len(second.calls) == 1
    assert first.calls[0]["attempt"] == second.calls[0]["attempt"] == 1
    assert llm.gate.provider_calls == len(inputs) == len(closed) == 2
    assert len(observed) == 4


def test_cancellation_closes_clone_without_spending(monkeypatch):
    llm, inputs, closed = manager(monkeypatch)

    def cancel():
        raise RuntimeError("synthetic cancellation")

    result = DirectVQAService(llm).run(image_bytes(), "Question", cancel_check=cancel)
    assert result.status == "failed" and not result.calls
    assert not inputs and len(closed) == 1 and llm.gate.provider_calls == 0


def test_role_must_be_a_configured_binding(monkeypatch):
    llm, _, _ = manager(monkeypatch)
    with pytest.raises(ValueError, match="configured model role"):
        DirectVQAService(llm, role="not-a-role")


def test_credential_fallback_remains_one_direct_generation(monkeypatch):
    class ProviderError(Exception):
        code = 503

    llm, _, _ = manager(monkeypatch)
    llm.gate.policy = EvaluationPolicy(fallback_api_key_env="GEMINI_FALLBACK_API_KEY")
    llm._credentials["GEMINI_FALLBACK_API_KEY"] = "synthetic-backup"
    attempts = []

    def invoke(self, *args, **kwargs):
        attempts.append(args[2])
        if len(attempts) == 1:
            raise ProviderError("do not persist raw provider details")
        return "White.", {"total_token_count": 17}, "STOP"

    monkeypatch.setattr(LLMManager, "_provider_call", invoke)
    result = DirectVQAService(llm).run(image_bytes(), "Which color?")
    assert result.answer_status == "benchmark_answered"
    assert len(result.calls) == 1 and llm.gate.provider_calls == 2
    assert result.calls[0]["credential_fallback_used"]
    assert [event["credential_slot"] for event in result.calls[0]["credential_attempts"]] == [
        "primary",
        "fallback",
    ]
    assert attempts == ["synthetic-vlm", "synthetic-vlm"]
    assert "synthetic-backup" not in result.model_dump_json()


def test_keyboard_interrupt_propagates_for_durable_runner_checkpoint(monkeypatch):
    llm, _, closed = manager(monkeypatch, error=KeyboardInterrupt())
    with pytest.raises(KeyboardInterrupt):
        DirectVQAService(llm).run(image_bytes(), "Question")
    assert len(closed) == 1


def test_empty_response_is_a_technical_failure(monkeypatch):
    llm, _, _ = manager(monkeypatch, answer="   ")
    result = DirectVQAService(llm).run(image_bytes(), "Which landmark?")
    assert result.status == "failed" and result.answer_status == "verification_unavailable"
    assert result.final_response is None
    assert result.errors[0]["error_code"] == "empty_model_response"
