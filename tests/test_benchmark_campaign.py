from pathlib import Path

import pytest
import yaml

from core.config import load_config
from scripts.benchmark_campaign import CampaignDefinition, run_campaign
from scripts.evaluate import read, save
from scripts.evaluation_job import JobDefinition, create_job, run_job


def demo_job(tmp_path, *, mode="direct"):
    policy = tmp_path / "policy.yaml"
    policy.write_text(
        yaml.safe_dump({"request_spacing_seconds": 0, "case_spacing_seconds": 0}), encoding="utf-8"
    )
    manifest = tmp_path / "cases.json"
    save(
        manifest,
        [
            {
                "case_id": "a",
                "image_path": str(Path("samples/chua_huong.jpg").resolve()),
                "image_family": "synthetic",
                "entity_group": "synthetic",
                "question": "Which color?",
                "slots": [
                    {
                        "slot_id": "s",
                        "question": "Which color?",
                        "kind": "visual",
                        "accepted_answers": ["red"],
                    }
                ],
            }
        ],
    )
    return create_job(
        JobDefinition(job_id="demo", execution_mode=mode, policy=str(policy)),
        manifest=manifest,
        destination=tmp_path / "job",
    )


def test_direct_job_uses_direct_service_and_unverified_answer_is_not_failure(tmp_path):
    directory = demo_job(tmp_path)
    state = run_job(directory, demo=True, sleep=lambda _: None)
    assert state["status"] == "completed" and state["technical_failures"] == 0
    result = read(directory / "shards/0000/predictions.json")[0]["result"]
    assert result["plan"]["execution_mode"] == "direct"
    assert len(result["calls"]) == 1 and result["status"] == "unverified"


def test_job_rejects_changed_pacing_before_any_paid_call(tmp_path):
    directory = demo_job(tmp_path)
    (tmp_path / "policy.yaml").write_text("request_spacing_seconds: 42\n", encoding="utf-8")
    with pytest.raises(ValueError, match="dependency changed"):
        run_job(directory, demo=True)
    assert read(directory / "state.json")["status"] == "queued"


def test_paused_campaign_does_not_advance_to_second_model(tmp_path, monkeypatch):
    jobs = []
    for name in ("flash", "lite"):
        directory = tmp_path / name
        save(directory / "job.json", {"model": name})
        save(directory / "state.json", {"status": "queued"})
        jobs.append(str(directory))
    from core.evaluation import digest

    save(
        tmp_path / "campaign.json",
        {
            "job_directories": jobs,
            "stage_job_hashes": {value: digest(read(Path(value) / "job.json")) for value in jobs},
        },
    )
    save(tmp_path / "state.json", {"status": "queued"})
    calls = []

    def run(directory, **kwargs):
        calls.append(directory.name)
        return {"status": "paused", "stop_reason": "provider_429"}

    monkeypatch.setattr("scripts.benchmark_campaign.run_job", run)
    monkeypatch.setattr("scripts.benchmark_campaign.campaign_summary", lambda *args: {})
    result = run_campaign(tmp_path)
    assert calls == ["flash"] and result["status"] == "paused"
    assert result["stop_reason"] == "provider_429"


def test_campaign_profiles_pin_requested_model_despite_global_model_env(monkeypatch):
    monkeypatch.setenv("GEMINI_MODEL", "another-global-model")
    assert (
        load_config("config/evaluation/viettravel-single-flash.yaml").roles["visual"].model
        == "gemini-3.5-flash"
    )
    assert (
        load_config("config/evaluation/viettravel-single-flash-lite.yaml").roles["visual"].model
        == "gemini-3.5-flash-lite"
    )
    definition = CampaignDefinition.model_validate(
        yaml.safe_load(
            Path("config/evaluation/viettravel-single-model-campaign.yaml").read_text("utf-8")
        )
    )
    assert "flash-job" in definition.stages[0]
    assert "flash-lite-job" in definition.stages[1]
    assert len(definition.stages) == 2


def test_completed_demo_stage_cannot_enter_live_campaign(tmp_path):
    from core.evaluation import digest

    job = tmp_path / "job"
    save(job / "job.json", {"total_cases": 1})
    save(job / "state.json", {"status": "completed", "completed_cases": 1, "model_mode": "demo"})
    value = str(job)
    save(
        tmp_path / "campaign.json",
        {
            "definition": {"campaign_id": "synthetic"},
            "job_directories": [value],
            "stage_job_hashes": {value: digest(read(job / "job.json"))},
        },
    )
    save(tmp_path / "state.json", {"status": "queued"})
    # Reporting uses a real job; isolate it to test the pre-provider mode guard.
    import unittest.mock

    with unittest.mock.patch("scripts.benchmark_campaign.campaign_summary", return_value={}):
        with pytest.raises(ValueError, match="mix demo and live"):
            run_campaign(tmp_path, demo=False)
