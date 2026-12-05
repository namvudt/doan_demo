import hashlib
import json

from core.config import AppConfig, BenchmarkAnswerPolicy


def test_new_default_selectors_preserve_legacy_snapshot_and_hash():
    config = AppConfig()
    expected = config.model_dump(mode="json")
    expected["benchmark_answer"].pop("mode")
    expected["benchmark_answer"].pop("output_contract")
    expected.pop("domain_profile", None)
    expected["config_hash"] = hashlib.sha256(json.dumps(expected, sort_keys=True).encode()).hexdigest()
    assert config.snapshot() == expected
    assert AppConfig.model_validate({k: v for k, v in expected.items() if k != "config_hash"}).snapshot() == expected


def test_v2_contract_remains_explicit_in_snapshot():
    for mode in ("forced", "grounded"):
        config = AppConfig(benchmark_answer=BenchmarkAnswerPolicy(mode=mode, output_contract="minimal_complete_v2"))
        assert config.snapshot()["benchmark_answer"]["mode"] == mode
        assert config.snapshot()["benchmark_answer"]["output_contract"] == "minimal_complete_v2"
