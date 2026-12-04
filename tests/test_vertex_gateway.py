import json
from types import SimpleNamespace

from core.config import AppConfig
from core.evaluation_runtime import EvaluationGate, EvaluationPolicy, PacedLLMManager
from core.gateway import LLMManager


def test_vertex_mode_preserves_config_snapshot_and_marks_roles_ready(tmp_path):
    sa_path = tmp_path / "sa.json"
    sa_path.write_text(json.dumps({"project_id": "demo-project"}), encoding="utf-8")

    cfg = AppConfig()
    api_key_mgr = LLMManager(config=cfg, credentials={"GEMINI_API_KEY": "fake-key"})
    vertex_mgr = LLMManager(
        config=cfg,
        credentials={
            "GEMINI_USE_VERTEX": "true",
            "VERTEX_CREDENTIALS_PATH": str(sa_path),
            "VERTEX_LOCATION": "global",
        },
    )

    assert api_key_mgr.config.snapshot() == vertex_mgr.config.snapshot()
    status = vertex_mgr.get_status()
    assert status["ready"] is True
    assert status["missing_roles"] == []
    provider, model, cred, dedicated = vertex_mgr._binding("coordinator", "gemini")
    assert provider == "gemini"
    assert model == cfg.providers["gemini"].model
    assert cred.startswith("vertex:demo-project:global:")
    assert dedicated is False


def test_vertex_client_built_with_vertexai_true(monkeypatch, tmp_path):
    sa_path = tmp_path / "sa.json"
    sa_path.write_text(json.dumps({"project_id": "demo-project"}), encoding="utf-8")

    captured = {}

    class DummyClient:
        def __init__(self, **kwargs):
            captured.update(kwargs)

        def close(self):
            pass

    monkeypatch.setattr("google.genai.Client", DummyClient)
    monkeypatch.setattr(
        LLMManager,
        "_load_vertex_credentials",
        classmethod(lambda cls, path, raw: SimpleNamespace(source=path)),
    )

    mgr = LLMManager(
        config=AppConfig(),
        credentials={
            "GEMINI_USE_VERTEX": "true",
            "VERTEX_CREDENTIALS_PATH": str(sa_path),
            "VERTEX_LOCATION": "us-central1",
        },
    )
    provider, model, cred, _ = mgr._binding("visual", "gemini")
    mgr._client(provider, model, cred)

    assert captured["vertexai"] is True
    assert captured["project"] == "demo-project"
    assert captured["location"] == "us-central1"
    assert captured["credentials"].source == str(sa_path)
    assert "api_key" not in captured


def test_paced_manager_ignores_aistudio_fallback_key_in_vertex_mode(tmp_path):
    sa_path = tmp_path / "sa.json"
    sa_path.write_text(json.dumps({"project_id": "demo-project"}), encoding="utf-8")

    gate = EvaluationGate(EvaluationPolicy(fallback_api_key_env="GEMINI_FALLBACK_API_KEY"))
    gate.credential_slot = "fallback"
    mgr = PacedLLMManager(
        gate=gate,
        config=AppConfig(),
        credentials={
            "GEMINI_USE_VERTEX": "true",
            "VERTEX_CREDENTIALS_PATH": str(sa_path),
            "GEMINI_FALLBACK_API_KEY": "should-not-be-used",
        },
    )
    assert mgr._gemini_fallback_key("gemini") == ""
