from pathlib import Path

import pytest

from core.config import load_config
from core.gateway import LLMManager

ROOT = Path(__file__).resolve().parents[1]
HYBRID = ROOT / "config/hanoi-evidence-hybrid.yaml"


@pytest.fixture
def clean_accuracy_env(monkeypatch):
    # Model/provider overrides are cleared by the shared no_network fixture.
    monkeypatch.delenv("HERITAGE_ACCURACY_ENABLED", raising=False)


def test_hybrid_preserves_evidence_policies_and_output_budgets(clean_accuracy_env):
    base = load_config(ROOT / "config/hanoi-evidence.yaml")
    hybrid = load_config(HYBRID)
    assert hybrid.workflow_version == base.workflow_version == "evidence-v2"
    assert hybrid.budget == base.budget
    assert hybrid.providers == base.providers
    assert hybrid.fallback_providers == base.fallback_providers == []
    assert hybrid.enable_generation == base.enable_generation is False
    assert {role: config.max_output_tokens for role, config in hybrid.roles.items()} == {
        role: config.max_output_tokens for role, config in base.roles.items()
    }

    crop_fields = {
        "judge_crop_enabled",
        "max_judge_crops",
        "crop_min_short_side",
        "crop_max_upscale",
    }
    hybrid_policy = hybrid.accuracy.model_dump()
    base_policy = base.accuracy.model_dump()
    hybrid_policy["image"] = hybrid.accuracy.image.model_dump(exclude=crop_fields)
    base_policy["image"] = base.accuracy.image.model_dump(exclude=crop_fields)
    assert hybrid_policy == base_policy
    assert not base.accuracy.image.judge_crop_enabled
    assert hybrid.accuracy.image.judge_crop_enabled
    assert hybrid.accuracy.image.max_judge_crops == 2
    assert hybrid.accuracy.image.crop_min_short_side == 640
    assert hybrid.accuracy.image.crop_max_upscale == 4


def test_hybrid_resolves_all_role_tiers_without_a_provider_call(clean_accuracy_env):
    config = load_config(HYBRID)
    manager = LLMManager(config=config, credentials={})
    expected_caps = {
        "coordinator": 2048,
        "visual": 4096,
        "knowledge": 4096,
        "generation": 2048,
        "aggregator": 4096,
        "judge": 8192,
    }
    try:
        for role, binding in config.roles.items():
            is_visual = role in {"visual", "judge"}
            expected_model = "gemini-3.5-flash" if is_visual else "gemini-3.5-flash-lite"
            assert manager._binding(role, "openai")[:2] == ("gemini", expected_model)
            assert binding.thinking_level == ("high" if is_visual else "minimal")
            assert (binding.max_output_tokens or config.budget.max_output_tokens) == expected_caps[
                role
            ]
        assert manager.calls == []
    finally:
        manager.close()


def test_hybrid_explicit_roles_survive_global_model_override(monkeypatch, clean_accuracy_env):
    monkeypatch.setenv("HERITAGE_CONFIG", str(HYBRID))
    monkeypatch.setenv("GEMINI_MODEL", "provider-default-override")
    config = load_config()
    assert config.providers["gemini"].model == "provider-default-override"
    assert config.roles["knowledge"].model == "gemini-3.5-flash-lite"
    assert config.roles["judge"].model == "gemini-3.5-flash"

    monkeypatch.setenv("KNOWLEDGE_MODEL", "role-model-override")
    overridden = load_config()
    manager = LLMManager(config=overridden, credentials={})
    try:
        assert manager._binding("knowledge", "gemini")[:2] == ("gemini", "role-model-override")
        assert overridden.roles["judge"] == config.roles["judge"]
    finally:
        manager.close()


def test_full_differs_from_hybrid_only_by_light_role_models(clean_accuracy_env):
    full = load_config(ROOT / "config/hanoi-evidence-full.yaml")
    hybrid = load_config(HYBRID)
    assert {r: c.model for r, c in full.roles.items()} == dict.fromkeys(full.roles, "gemini-3.5-flash")
    for role, binding in hybrid.roles.items():
        expected = full.roles[role].model_dump()
        if role not in {"visual", "judge"}:
            expected["model"] = binding.model
        assert binding.model_dump() == expected
    assert full.accuracy == hybrid.accuracy
    assert full.budget == hybrid.budget
