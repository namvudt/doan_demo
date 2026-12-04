from types import SimpleNamespace

import httpx
import pytest
from pydantic import ValidationError

from core.config import AppConfig
from core.evaluation_runtime import EvaluationGate, EvaluationPolicy, PacedLLMManager
from core.gateway import BudgetExceeded, LLMManager


class ProviderError(Exception):
    def __init__(self, code, retry_after=None):
        self.code = code
        self.response = SimpleNamespace(
            headers={} if retry_after is None else {"retry-after": str(retry_after)}
        )
        super().__init__("private synthetic provider detail")


def manager(monkeypatch, outcomes, **policy_options):
    clock = SimpleNamespace(now=1000.0)

    def sleep(seconds):
        clock.now += seconds

    policy = EvaluationPolicy(
        fallback_api_key_env="GEMINI_FALLBACK_API_KEY",
        transient_retries=policy_options.pop("transient_retries", 1),
        **policy_options,
    )
    paced = EvaluationGate(policy, monotonic=lambda: clock.now, wall=lambda: clock.now, sleep=sleep)
    instance = PacedLLMManager(
        gate=paced,
        config=AppConfig(),
        credentials={
            "GEMINI_API_KEY": "synthetic-primary",
            "GEMINI_FALLBACK_API_KEY": "synthetic-backup",
        },
    )
    monkeypatch.setattr(
        LLMManager, "_client", lambda self, provider, model, key: SimpleNamespace(marker=key)
    )
    seen = []

    def call(self, provider, client, model, *args, **kwargs):
        seen.append((client.marker, model))
        result = outcomes.pop(0)
        if isinstance(result, Exception):
            raise result
        return result, None, "STOP"

    monkeypatch.setattr(LLMManager, "_provider_call", call)
    return instance, paced, seen


@pytest.mark.parametrize("failure", [ProviderError(504), httpx.ReadError("synthetic")])
def test_transient_retry_is_paced_and_keeps_model_and_credential(monkeypatch, failure):
    instance, paced, seen = manager(monkeypatch, [failure, "ok"])
    response, metadata = instance.call_llm("synthetic", agent_role="visual")
    assert response == "ok"
    assert len(seen) == 2 and seen[0] == seen[1]
    assert seen[0][0] == "synthetic-primary"
    assert paced.request_start_times == [1000, 1030]
    assert paced.provider_calls == 2
    assert [event["status"] for event in paced.provider_events] == ["error", "success"]
    assert len({event["call_id"] for event in paced.provider_events}) == 1
    assert len(metadata["credential_attempts"]) == 2
    assert not metadata["credential_fallback_used"]
    assert "private synthetic provider detail" not in str(paced.snapshot())


def test_transient_retry_honors_retry_after_and_bounded_exponential_backoff(monkeypatch):
    instance, paced, seen = manager(
        monkeypatch,
        [ProviderError(504, retry_after=45), ProviderError(504), "ok"],
        request_spacing_seconds=0,
        transient_retries=2,
        transient_backoff_seconds=30,
    )
    assert instance.call_llm("synthetic", agent_role="visual")[0] == "ok"
    assert len(seen) == 3
    assert paced.request_start_times == [1000, 1045, 1105]


def test_transient_retries_are_opt_in_and_exhaustion_is_bounded(monkeypatch):
    instance, paced, seen = manager(
        monkeypatch, [ProviderError(504), "must not use"], transient_retries=0
    )
    with pytest.raises(RuntimeError):
        instance.call_llm("synthetic", agent_role="visual")
    assert len(seen) == paced.provider_calls == 1
    instance, paced, seen = manager(
        monkeypatch, [ProviderError(504), ProviderError(504), "must not use"]
    )
    with pytest.raises(RuntimeError):
        instance.call_llm("synthetic", agent_role="visual")
    assert len(seen) == paced.provider_calls == 2


def test_503_fallback_can_retry_504_on_backup_without_changing_model(monkeypatch):
    instance, paced, seen = manager(monkeypatch, [ProviderError(503), ProviderError(504), "ok"])
    assert instance.call_llm("synthetic", agent_role="visual")[0] == "ok"
    assert [key for key, _ in seen] == [
        "synthetic-primary",
        "synthetic-backup",
        "synthetic-backup",
    ]
    assert len({model for _, model in seen}) == 1
    assert paced.request_start_times == [1000, 1060, 1090]


@pytest.mark.parametrize("code", [400, 401, 403, 404, 429])
def test_nonretryable_or_quota_failure_does_not_spend_retry(monkeypatch, code):
    instance, paced, seen = manager(monkeypatch, [ProviderError(code), "must not use"])
    with pytest.raises(Exception):
        instance.call_llm("synthetic", agent_role="visual")
    assert len(seen) == paced.provider_calls == 1
    assert paced.credential_slot == "primary"
    if code == 429:
        assert paced.stop_reason == "provider_429"


def test_retry_cannot_exceed_provider_budget(monkeypatch):
    instance, paced, seen = manager(
        monkeypatch, [ProviderError(504), "must not use"], max_provider_calls=1
    )
    with pytest.raises(RuntimeError):
        instance.call_llm("synthetic", agent_role="visual")
    assert len(seen) == paced.provider_calls == 1
    assert paced.stop_reason == "provider_call_budget"


def test_retry_cannot_exceed_remaining_deadline(monkeypatch):
    instance, paced, seen = manager(
        monkeypatch,
        [ProviderError(504), "must not use"],
        request_spacing_seconds=0,
        transient_backoff_seconds=60,
    )
    monkeypatch.setattr(instance, "remaining_seconds", lambda: 30)
    with pytest.raises(BudgetExceeded):
        instance.call_llm("synthetic", agent_role="visual")
    assert len(seen) == paced.provider_calls == 1


def test_retry_wait_observes_cancellation(monkeypatch):
    instance, paced, seen = manager(monkeypatch, [ProviderError(504), "must not use"])

    class Cancelled(Exception):
        pass

    def cancel():
        if seen:
            raise Cancelled()

    instance.cancel_check = cancel
    with pytest.raises(Cancelled):
        instance.call_llm("synthetic", agent_role="visual")
    assert len(seen) == paced.provider_calls == 1


def test_transient_policy_is_bounded():
    assert EvaluationPolicy().transient_retries == 0
    for options in (
        {"transient_retries": -1},
        {"transient_retries": 3},
        {"transient_backoff_seconds": -1},
        {"transient_backoff_seconds": 601},
    ):
        with pytest.raises(ValidationError):
            EvaluationPolicy(**options)
