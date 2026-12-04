import pytest

from scripts.evaluate import read, save
from scripts.evaluation_supervisor import supervise


@pytest.fixture
def job(tmp_path):
    save(tmp_path / 'state.json', {'status': 'queued'})
    return tmp_path


def runner(job, reasons):
    attempts = []

    def run(directory, *, resume):
        attempts.append(resume)
        reason = reasons.pop(0)
        state = {'status': 'completed' if reason is None else 'paused', 'stop_reason': reason}
        save(job / 'state.json', state)
        return state
    return attempts, run


def clock():
    now = [0]

    def sleep(seconds):
        now[0] += seconds
    return now, sleep


def test_transient_pause_waits_and_resumes_without_replaying(job):
    attempts, run = runner(job, ['provider_unavailable', None])
    now, sleep = clock()
    result = supervise(job, run=run, wall=lambda: now[0], sleep=sleep)
    assert result['status'] == 'completed'
    assert attempts == [False, True]
    assert now[0] == 60
    assert result['recovery_history'][0]['replayed_cases'] == 0


def test_repeated_failures_back_off_then_stop(job):
    attempts, run = runner(job, ['provider_unavailable'] * 4)
    now, sleep = clock()
    result = supervise(job, run=run, wall=lambda: now[0], sleep=sleep)
    assert result['reason'] == 'recovery_limit'
    assert len(attempts) == 4
    assert now[0] == 60 + 120 + 240


@pytest.mark.parametrize('reason', ['provider_429', 'fallback_credential_rejected', 'operator_pause', 'job_provider_budget', 'technical_failure_streak'])
def test_non_transport_pauses_never_auto_resume(job, reason):
    attempts, run = runner(job, [reason])
    assert supervise(job, run=run)['reason'] == reason
    assert attempts == [False]


def test_retry_after_and_operator_pause_during_cooldown(job):
    save(job / 'state.json', {'status': 'paused', 'stop_reason': 'provider_unavailable', 'retry_not_before': 120})
    attempts, run = runner(job, [None])
    now = [0]

    def sleep(seconds):
        now[0] += seconds
        (job / 'PAUSE').write_text('stop')

    assert supervise(job, run=run, wall=lambda: now[0], sleep=sleep)['reason'] == 'operator_pause'
    assert not attempts
    assert (job / 'PAUSE').exists()


def test_interrupted_paid_case_requires_review(job):
    save(job / 'shards/0000/predictions.run.json', {'active_case_id': 'paid-case'})
    attempts, run = runner(job, [None])
    assert supervise(job, run=run)['reason'] == 'interrupted_case_requires_review'
    assert not attempts


def test_successful_progress_resets_consecutive_recovery_limit(job):
    attempts = []

    def run(directory, *, resume):
        attempts.append(resume)
        if len(attempts) == 4:
            state = {'status': 'completed'}
        else:
            records = [{'result': {'status': 'reviewed'}} for _ in attempts]
            save(job / 'shards/0000/predictions.json', records)
            state = {'status': 'paused', 'stop_reason': 'provider_unavailable'}
        save(job / 'state.json', state)
        return state

    now, sleep = clock()
    assert supervise(job, run=run, wall=lambda: now[0], sleep=sleep, max_recovery_attempts=1)['status'] == 'completed'
    assert now[0] == 180
    assert len(attempts) == 4


def test_worker_exception_is_recorded_and_not_retried(job):
    def run(directory, *, resume):
        raise ValueError('dependency changed')
    with pytest.raises(ValueError):
        supervise(job, run=run)
    assert read(job / 'supervisor.state.json')['reason'] == 'worker_exception_requires_review'


def test_persisted_quota_pause_is_not_resumed_on_restart(job):
    save(job / 'state.json', {'status': 'paused', 'stop_reason': 'provider_429'})
    attempts, run = runner(job, [None])
    assert supervise(job, run=run)['reason'] == 'provider_429'
    assert not attempts


def test_retry_after_is_respected_before_paid_resume(job):
    save(job / 'state.json', {'status': 'paused', 'stop_reason': 'provider_unavailable', 'retry_not_before': 500})
    now, sleep = clock()
    def run(directory, *, resume):
        assert now[0] == 500
        return {'status': 'completed'}
    assert supervise(job, run=run, wall=lambda: now[0], sleep=sleep)['status'] == 'completed'


def test_completed_job_never_runs_again(job):
    save(job / 'state.json', {'status': 'completed'})
    attempts, run = runner(job, [None])
    assert supervise(job, run=run)['status'] == 'completed'
    assert not attempts
