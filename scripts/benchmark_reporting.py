"""Comparable raw-answer diagnostics; no reference is ever sent to a model."""

import statistics
from collections import Counter

from core.benchmark_results import technical_failure
from scripts.viettravel import canonical_image_source


def exposure_ledger(cases, provenance, prior_report=None, metadata_rows=None):
    """Freeze known development exposure without claiming complete contamination detection."""
    previous = (prior_report or {}).get("case_results", [])
    exact = {row["case_id"] for row in previous}
    declared = set(provenance.get("development_exposed_test_ids", []))
    images = {row["image"] for row in previous}
    metadata = metadata_rows if metadata_rows is not None else provenance.get("records", [])
    known = [row for row in metadata if row["id"] in exact or row.get("image") in images]
    sources = {canonical_image_source(row) for row in known} - {""}
    entities = {row.get("wikidata_qid") for row in known} - {None, ""}
    by_id = {row["id"]: row for row in metadata}
    flags = {}
    for case in cases:
        identifier = case.case_id
        row = by_id.get(identifier, {})
        labels = []
        for label, match in (
            ("exact_case", identifier in exact),
            ("previously_declared", identifier in declared),
            ("same_image", row.get("image") in images),
            ("same_image_source", bool(sources) and canonical_image_source(row) in sources),
            ("same_known_entity", bool(entities) and row.get("wikidata_qid") in entities),
        ):
            if match:
                labels.append(label)
        flags[identifier] = labels
    return {
        "method": "known_prior_case_image_source_entity_overlap_v1",
        "note": "Known exposure only; absence of a flag does not prove no pretraining or development exposure.",
        "case_count": len(cases),
        "known_exposed_cases": sum(bool(labels) for labels in flags.values()),
        "counts_by_flag": dict(Counter(label for labels in flags.values() for label in labels)),
        "case_flags": flags,
    }


def raw_answer_metrics(records, cases, sources, ledger, agreement):
    """Use exactly final_response and the same normalization/F1 for every execution mode."""
    buckets = {}
    statuses, requested, resolved = Counter(), Counter(), Counter()
    agent_calls, agent_tokens, durations = Counter(), Counter(), []
    slot_statuses, contracts = Counter(), Counter()
    nonempty_answers = 0
    errors = refused = 0
    seen = set()
    for record in records:
        identifier = record["case_id"]
        if identifier not in cases or identifier in seen:
            raise ValueError("Unknown or duplicate prediction in job summary")
        seen.add(identifier)
        result = record["result"]
        failed = technical_failure(result)
        errors += bool(result.get("errors"))
        status = result.get("answer_status") or result.get("status")
        statuses[status] += 1
        contracts[(result.get("plan") or {}).get("answer_contract", "legacy")] += 1
        nonempty_answers += bool((result.get("final_response") or "").strip()) and not failed
        slot_statuses.update(slot["status"] for slot in result.get("slot_results", []))
        refused += status == "benchmark_refused"
        exact, f1 = agreement(
            result.get("final_response") or "", cases[identifier]["slots"][0]["accepted_answers"]
        )
        exposed = bool(ledger.get("case_flags", {}).get(identifier))
        units = len(cases[identifier]["slots"][0]["accepted_answers"][0].split())
        length_group = "1-5" if units <= 5 else "6-20" if units <= 20 else "21+"
        for name in (
            "all_test",
            "known_exposed" if exposed else "not_known_exposed",
            "source:" + sources.get(identifier, "unclassified"),
            "reference_length:" + length_group,
        ):
            bucket = buckets.setdefault(
                name, {"cases": 0, "technical_failures": 0, "exact": 0, "f1": 0.0}
            )
            bucket["cases"] += 1
            bucket["technical_failures"] += failed
            bucket["exact"] += 0 if failed else exact
            bucket["f1"] += 0 if failed else f1
        duration = result.get("duration")
        if isinstance(duration, (int, float)):
            durations.append(duration)
        for call in result.get("calls", []):
            role = call.get("agent_role", "unknown")
            agent_calls[role] += 1
            requested[call.get("model_used", "unknown")] += 1
            resolved[call.get("response_model_version", "not_reported")] += 1
            tokens = (call.get("usage") or {}).get("total_token_count")
            if isinstance(tokens, int):
                agent_tokens[role] += tokens
    groups = {
        name: {
            "cases": value["cases"],
            "technical_failures": value["technical_failures"],
            "exact_match": value["exact"] / value["cases"],
            "token_f1": value["f1"] / value["cases"],
        }
        for name, value in buckets.items()
    }
    return {
        "scoring_input": "result.final_response",
        "normalization": "existing_reference_agreement_v1",
        "status": "completed" if len(seen) == len(cases) else "partial",
        "completed_cases": len(seen),
        "total_cases": len(cases),
        "completion_fraction": len(seen) / len(cases) if cases else 0,
        "groups": groups,
        "answer_statuses": dict(statuses),
        "slot_statuses": dict(slot_statuses),
        "answer_contracts": dict(contracts),
        "nonempty_answer_fraction": nonempty_answers / len(seen) if seen else 0,
        "cases_with_agent_errors": errors,
        "model_refusals": refused,
        "requested_models_by_logical_call": dict(requested),
        "response_model_versions_by_logical_call": dict(resolved),
        "logical_calls_by_role": dict(agent_calls),
        "reported_tokens_by_role": dict(agent_tokens),
        "mean_case_seconds": statistics.mean(durations) if durations else None,
        "median_case_seconds": statistics.median(durations) if durations else None,
        "note": "String agreement with upstream answers, not human-verified historical accuracy. Failed attempts remain in the denominator. Unattempted cases have no score.",
    }
