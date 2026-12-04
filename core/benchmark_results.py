"""Distinguish an unverified benchmark candidate from a failed provider request."""


def technical_failure(result):
    if result.get("status") == "failed":
        return True
    if result.get("status") != "unverified":
        return False
    mode = (result.get("plan") or {}).get("execution_mode")
    candidate = result.get("answer_status") in {"benchmark_answered", "benchmark_refused"}
    return not (
        mode in {"direct", "forced_answer"}
        and candidate
        and bool((result.get("final_response") or "").strip())
    )
