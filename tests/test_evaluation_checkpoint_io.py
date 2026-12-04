from pathlib import Path
from types import SimpleNamespace

import pytest

from core.config import AppConfig
from core.evaluation_runtime import EvaluationGate, EvaluationPolicy
from scripts import evaluate
from tests.test_evaluation_runtime import inputs


def test_atomic_save_retries_access_denied_without_changing_old_file(tmp_path, monkeypatch):
    output = tmp_path / "checkpoint.json"
    evaluate.save(output, {"old": True})
    original = Path.replace
    attempts, waits = [], []

    def replace(source, target):
        attempts.append(source)
        assert evaluate.read(output) == {"old": True}
        if len(attempts) < 4:
            raise PermissionError("Simulated sharing conflict")
        return original(source, target)

    monkeypatch.setattr(Path, "replace", replace)
    monkeypatch.setattr(evaluate.time, "sleep", waits.append)
    evaluate.save(output, {"new": True})
    assert evaluate.read(output) == {"new": True}
    assert len(attempts) == 4 and len(set(attempts)) == 1
    assert waits == list(evaluate.REPLACE_RETRY_DELAYS[:3])
    assert not list(tmp_path.glob("*.tmp"))


def test_persistent_access_denied_is_bounded_and_keeps_recovery_json(tmp_path, monkeypatch):
    output = tmp_path / "checkpoint.json"
    evaluate.save(output, {"old": True})
    attempts, waits = [], []

    def replace(source, target):
        attempts.append(source)
        raise PermissionError("Simulated persistent access denied")

    monkeypatch.setattr(Path, "replace", replace)
    monkeypatch.setattr(evaluate.time, "sleep", waits.append)
    with pytest.raises(PermissionError):
        evaluate.save(output, {"new": True})
    assert len(attempts) == len(evaluate.REPLACE_RETRY_DELAYS) + 1
    assert waits == list(evaluate.REPLACE_RETRY_DELAYS)
    assert evaluate.read(output) == {"old": True}
    assert evaluate.read(attempts[0]) == {"new": True}


def test_unrelated_io_error_does_not_retry_or_overwrite_checkpoint(tmp_path, monkeypatch):
    output = tmp_path / "checkpoint.json"
    evaluate.save(output, {"old": True})

    def replace(*_):
        raise OSError("Simulated disk error")

    monkeypatch.setattr(Path, "replace", replace)
    monkeypatch.setattr(evaluate.time, "sleep", lambda _: pytest.fail("No disk-error retries"))
    with pytest.raises(OSError):
        evaluate.save(output, {"new": True})
    assert evaluate.read(output) == {"old": True}


def test_checkpoint_sharing_conflict_does_not_repeat_provider_call(tmp_path, monkeypatch):
    output = tmp_path / "predictions.json"
    policy = EvaluationPolicy(case_spacing_seconds=0)
    calls, failures = [], []
    original = Path.replace

    def replace(source, target):
        if (
            target == output.with_suffix(".run.json")
            and evaluate.read(source).get("completed_case_ids") == ["case-0"]
            and len(failures) < 3
        ):
            failures.append(True)
            raise PermissionError("Simulated post-result checkpoint conflict")
        return original(source, target)

    def run(content, question):
        calls.append(question)
        return SimpleNamespace(model_dump=lambda **_: {"status": "reviewed"})

    monkeypatch.setattr(Path, "replace", replace)
    monkeypatch.setattr(evaluate.time, "sleep", lambda _: None)
    cases = inputs(tmp_path)
    service = SimpleNamespace(config=AppConfig(), run=run)
    options = dict(output=output, policy=policy, model_mode="live", sleep=lambda _: None)
    evaluate.run_predictions(cases, service, gate=EvaluationGate(policy), **options)
    assert len(calls) == 3 and len(failures) == 3
    assert evaluate.read(output.with_suffix(".run.json"))["status"] == "completed"
    evaluate.run_predictions(cases, service, gate=EvaluationGate(policy), resume=True, **options)
    assert len(calls) == 3
