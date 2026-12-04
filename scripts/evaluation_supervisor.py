"""Bounded automatic recovery for durable evaluation jobs after transport pauses."""

import time
from pathlib import Path

from core.benchmark_results import technical_failure
from scripts.evaluate import output_lock, read, save
from scripts.evaluation_job import run_job

RECOVERABLE = {"provider_unavailable", "provider_503"}


def successful_cases(directory):
    return sum(
        not technical_failure(row["result"])
        for file in directory.glob("shards/*/predictions.json")
        for row in read(file)
    )


def supervise(directory, *, run=run_job, wall=time.time, sleep=time.sleep,
              max_recovery_attempts=3, base_delay_seconds=60, max_delay_seconds=300,
              allow_initial_resume=False):
    """Retry within existing job budgets; never replay records or clear operator pauses.

    The SDK retries the failing call using EvaluationPolicy first. This outer
    recovery resumes only pending cases after an exhausted transport pause.
    Three consecutive pauses without a successful case stop automatic recovery.
    """
    directory = Path(directory)
    if max_recovery_attempts < 0 or base_delay_seconds <= 0 or max_delay_seconds < base_delay_seconds:
        raise ValueError("Invalid recovery limits")
    history, consecutive, initial = [], 0, True

    def checkpoint(status, **fields):
        value = {"status": status, "updated_at": wall(), "consecutive_recoveries": consecutive,
                 "recovery_history": history, **fields}
        save(directory / "supervisor.state.json", value)
        return value

    with output_lock(directory / "supervisor"):
        while True:
            if (directory / "PAUSE").exists():
                return checkpoint("stopped", reason="operator_pause")
            if (directory / "worker.lock").exists():
                return checkpoint("stopped", reason="worker_already_running")
            if any(read(f).get("active_case_id") for f in directory.glob("shards/*/predictions.run.json")):
                return checkpoint("stopped", reason="interrupted_case_requires_review")
            state = read(directory / "state.json")
            if state["status"] == "completed":
                return checkpoint("completed")
            if state["status"] == "running":
                return checkpoint("stopped", reason="stale_running_state_requires_review")
            if (state["status"] == "paused" and state.get("stop_reason") not in RECOVERABLE
                    and not (initial and allow_initial_resume)):
                return checkpoint("stopped", reason=state.get("stop_reason", "not_recoverable"))
            # A resumed process must also honor a persisted provider Retry-After.
            deadline = state.get("retry_not_before") or 0
            if deadline > wall():
                checkpoint("cooldown", retry_not_before=deadline)
                while wall() < deadline:
                    if (directory / "PAUSE").exists():
                        return checkpoint("stopped", reason="operator_pause")
                    sleep(min(1, deadline - wall()))
            before = successful_cases(directory)
            initial = False
            checkpoint("running")
            try:
                state = run(directory, resume=state["status"] != "queued")
            except Exception:
                checkpoint("stopped", reason="worker_exception_requires_review")
                raise
            if state["status"] == "completed":
                return checkpoint("completed")
            if state.get("stop_reason") not in RECOVERABLE:
                return checkpoint("stopped", reason=state.get("stop_reason", "not_recoverable"))
            if successful_cases(directory) > before:
                consecutive = 0
            if consecutive >= max_recovery_attempts:
                return checkpoint("stopped", reason="recovery_limit")
            delay = min(max_delay_seconds, base_delay_seconds * (2 ** consecutive))
            consecutive += 1
            deadline = max(wall() + delay, state.get("retry_not_before") or 0)
            history.append({"recorded_at": wall(), "reason": state["stop_reason"],
                            "retry_not_before": deadline, "attempt": consecutive,
                            "completed_cases": state.get("completed_cases"), "replayed_cases": 0})
            checkpoint("cooldown", retry_not_before=deadline)
            while wall() < deadline:
                if (directory / "PAUSE").exists():
                    return checkpoint("stopped", reason="operator_pause")
                sleep(min(1, deadline - wall()))
