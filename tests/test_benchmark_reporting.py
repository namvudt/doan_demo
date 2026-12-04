from types import SimpleNamespace

from core.benchmark_results import technical_failure
from scripts.benchmark_reporting import exposure_ledger, raw_answer_metrics
from scripts.evaluation_job import reference_agreement


def prediction(identifier, answer, *, status="unverified", mode="direct", **extras):
    return {
        "case_id": identifier,
        "result": {
            "status": status,
            "answer_status": "benchmark_answered",
            "plan": {"execution_mode": mode},
            "final_response": answer,
            **extras,
        },
    }


def test_all_test_raw_metrics_keep_exposed_answers_and_provider_failures():
    cases = {name: {"slots": [{"accepted_answers": ["red"]}]} for name in ("a", "b", "c")}
    records = [
        prediction("a", "red"),
        prediction("b", "red"),
        prediction("c", "red", status="failed"),
    ]
    result = raw_answer_metrics(
        records,
        cases,
        {"a": "original", "b": "kg_generated"},
        {"case_flags": {"a": ["exact_case"]}},
        reference_agreement,
    )
    assert result["status"] == "completed"
    assert result["groups"]["all_test"]["exact_match"] == 2 / 3
    assert result["groups"]["all_test"]["technical_failures"] == 1
    assert result["groups"]["known_exposed"]["exact_match"] == 1
    assert result["groups"]["not_known_exposed"]["exact_match"] == 0.5


def test_raw_scoring_never_substitutes_recognition_name_for_final_response():
    records = [
        prediction(
            "a",
            "wrong",
            recognition={"name": "right"},
            requested_slots=[{"evidence_type": "identity"}],
        )
    ]
    result = raw_answer_metrics(
        records, {"a": {"slots": [{"accepted_answers": ["right"]}]}}, {}, {}, reference_agreement
    )
    assert result["groups"]["all_test"]["exact_match"] == 0


def test_empty_or_ordinary_unverified_result_is_still_a_technical_failure():
    assert technical_failure(prediction("a", "", status="unverified")["result"])
    assert technical_failure(prediction("a", "red", mode="multiagent")["result"])
    assert not technical_failure(prediction("a", "red", mode="forced_answer")["result"])
    refused = prediction("a", "Cannot determine.", answer_status="benchmark_refused")["result"]
    assert not technical_failure(refused)


def test_metrics_report_requested_and_response_versions_separately():
    calls = [
        {
            "agent_role": "visual",
            "model_used": "requested",
            "response_model_version": "resolved",
            "usage": {"total_token_count": 9},
        }
    ]
    result = raw_answer_metrics(
        [prediction("a", "red", calls=calls)],
        {"a": {"slots": [{"accepted_answers": ["red"]}]}},
        {},
        {},
        reference_agreement,
    )
    assert result["requested_models_by_logical_call"] == {"requested": 1}
    assert result["response_model_versions_by_logical_call"] == {"resolved": 1}
    assert result["reported_tokens_by_role"] == {"visual": 9}


def test_exposure_uses_validation_sources_and_entities_without_answer_text():
    metadata = [
        {
            "id": "old-val",
            "image": "val.jpg",
            "wikidata_qid": "Q1",
            "source_image": {"url": "https://example.org/shared"},
        },
        {
            "id": "new-test",
            "image": "new.jpg",
            "wikidata_qid": "Q1",
            "source_image": {"url": "https://example.org/shared"},
        },
        {"id": "other-test", "image": "other.jpg", "wikidata_qid": "Q2"},
    ]
    cases = [SimpleNamespace(case_id=value) for value in ("new-test", "other-test")]
    report = {"case_results": [{"case_id": "old-val", "image": "val.jpg"}]}
    ledger = exposure_ledger(cases, {}, report, metadata)
    assert set(ledger["case_flags"]["new-test"]) == {"same_image_source", "same_known_entity"}
    assert ledger["case_flags"]["other-test"] == []
    assert ledger["known_exposed_cases"] == 1
