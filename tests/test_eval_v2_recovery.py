import json

import pytest

from core import preflight
from core.model_errors import failure_info
from tests.test_evaluation_transient import ProviderError, manager


def probes(monkeypatch, outcomes, **options):
    instance, gate, _ = manager(monkeypatch, [], request_spacing_seconds=0, **options)
    seen = []

    def probe(_manager, provider, model, credential, *, timeout=None):
        seen.append(credential)
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome

    monkeypatch.setattr(preflight, "probe_model_metadata", probe)
    return instance, gate, seen


def test_metadata_timeout_retries_and_does_not_count_as_generation(monkeypatch):
    instance, gate, seen = probes(monkeypatch, [TimeoutError("private key secret"), None])
    instance._preflight_probe("gemini", "synthetic", "synthetic-primary")
    assert len(seen) == gate.provider_calls == 2
    assert gate.request_start_times == [1000, 1010]
    assert gate.snapshot()["provider_metadata_requests"] == 2
    assert gate.snapshot()["provider_generation_requests"] == 0
    assert "private key secret" not in json.dumps(gate.snapshot())


def test_metadata_503_recovery_honors_backoff(monkeypatch):
    instance, gate, seen = probes(monkeypatch, [ProviderError(503), None])
    instance._preflight_probe("gemini", "synthetic", "synthetic-primary")
    assert seen == ["synthetic-primary", "synthetic-backup"]
    assert gate.request_start_times == [1000, 1060]
    assert gate.credential_slot == "fallback" and not gate.stop_reason


@pytest.mark.parametrize(
    ("failure", "reason", "attempts"),
    [
        (TimeoutError("private detail"), "provider_unavailable", 2),
        (ProviderError(401), "model_configuration", 1),
        (ProviderError(429, retry_after=180), "provider_429", 1),
    ],
)
def test_metadata_failure_is_bounded_and_preserves_typed_pause(
    monkeypatch, failure, reason, attempts
):
    instance, gate, seen = probes(monkeypatch, [failure, failure])
    with pytest.raises(type(failure)):
        instance._preflight_probe("gemini", "synthetic", "synthetic-primary")
    assert len(seen) == attempts
    assert gate.stop_reason == reason
    if reason == "provider_429":
        assert gate.retry_not_before == 1180
        assert gate.credential_slot == "primary"


def test_preflight_diagnostics_are_structured_and_cache_deduplicates(monkeypatch):
    with preflight._lock:
        preflight._cache.clear()
    instance, gate, seen = probes(monkeypatch, [None])
    report = instance.preflight(["coordinator", "visual", "judge"])
    assert report["ready"]
    assert len(seen) == 1
    assert gate.snapshot()["provider_metadata_requests"] == 1
    assert instance.preflight(["coordinator"])["ready"]
    assert len(seen) == 1


def test_preflight_exhaustion_preserves_status_and_safe_inner_error(monkeypatch):
    with preflight._lock:
        preflight._cache.clear()
    instance, _, _ = probes(monkeypatch, [ProviderError(401)])
    with pytest.raises(preflight.PreflightFailed) as caught:
        preflight.ensure_ready(instance, ["coordinator"])
    diagnostic = failure_info(caught.value)
    assert diagnostic["provider_status_code"] == 401
    assert diagnostic["error_category"] == "configuration"
    assert "private synthetic provider detail" not in json.dumps(diagnostic)
