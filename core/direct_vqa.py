"""Single-model image/question predictions using the shared benchmark transport.

This service deliberately performs no planning, retrieval, evidence verification,
or model-based scoring. A generated answer remains unverified, including when it
is a useful benchmark prediction. Reference answers never enter this interface.
"""

import time
from io import BytesIO
from uuid import uuid4

from PIL import Image

from core.benchmark_answers import (
    benchmark_instruction,
    classify_benchmark_answer,
)
from core.images import fingerprint, validate_image
from core.model_errors import EmptyModelResponse, failure_info
from core.observability import trace_operation
from core.runtime_logging import log_context, log_event
from core.schemas import RunResult, StageEvent


class DirectVQAService:
    """Implement the ``run_predictions`` service interface with one generation.

    ``role`` is a configuration binding, not an additional agent: no Visual Agent
    prompt or workflow is called. Provider retries/key fallback, if configured,
    remain the responsibility of the supplied model manager and evaluation gate.
    """

    def __init__(self, llm, *, role="visual", benchmark=True, attempt_observer=None):
        if role not in llm.config.roles:
            raise ValueError("Direct VQA requires a configured model role")
        self.llm = llm
        self.config = llm.config
        self.role = role
        self.benchmark = benchmark
        self.attempt_observer = attempt_observer

    def run(self, image_data, query, audience="tourist", *, run_id=None, cancel_check=None):
        query = query.strip()
        if not query or len(query) > 4000 or audience not in {"tourist", "student"}:
            raise ValueError("Invalid question or audience")
        normalized = validate_image(image_data, self.config)
        run_id = str(run_id or uuid4())
        llm = self.llm.for_run(benchmark=self.benchmark)
        llm.cancel_check = cancel_check
        llm.attempt_observer = self.attempt_observer
        snapshot = llm.config.snapshot()
        started = time.monotonic()
        response, metadata, errors = None, {}, []
        outcome = "empty"
        try:
            with (
                log_context(run_id=run_id, trace_id=run_id),
                trace_operation(
                    "heritage-vqa.direct",
                    run_id=run_id,
                    inputs={"query": query, "audience": audience, "image_data": normalized},
                    metadata={"agent_role": self.role, "config_hash": snapshot["config_hash"]},
                ) as span,
            ):
                log_event("run.started", status="running", agent_role=self.role)
                try:
                    if cancel_check:
                        cancel_check()
                    with Image.open(BytesIO(normalized)) as image:
                        response, metadata = llm.call_llm(
                            prompt=query,
                            system_instruction=benchmark_instruction(self.config.benchmark_answer),
                            image=image,
                            agent_role=self.role,
                            temperature=0,
                        )
                    outcome = classify_benchmark_answer(response)
                    if outcome == "empty":
                        raise EmptyModelResponse(text=response or "")
                except Exception as error:
                    errors.append(failure_info(error, role=self.role))
                    partial = getattr(error, "partial_response", None)
                    if partial:
                        response = partial
                    span.error = type(error).__name__
                duration = time.monotonic() - started
                failed = bool(errors)
                status = "failed" if failed else "unverified"
                answer_status = (
                    "verification_unavailable"
                    if failed
                    else "benchmark_refused"
                    if outcome == "refusal"
                    else "benchmark_answered"
                )
                node_metadata = {
                    **metadata,
                    "status": "failed" if failed else "completed",
                    "duration": duration,
                    "execution_mode": "direct",
                    "verification_status": "not_performed",
                    "answer_outcome": outcome,
                    "model_call_status": metadata.get("status"),
                }
                result = RunResult(
                    run_id=run_id,
                    fingerprint=fingerprint(normalized, query, audience, snapshot["config_hash"]),
                    query=query,
                    audience=audience,
                    status=status,
                    answer_status=answer_status,
                    final_response=None if failed else response,
                    draft_response=response,
                    plan={
                        "execution_mode": "direct",
                        "model_role": self.role,
                        **(
                            {"answer_contract": self.config.benchmark_answer.output_contract}
                            if self.config.benchmark_answer.output_contract != "legacy_short"
                            else {}
                        ),
                    },
                    expert_results={"direct": {"response": response, "metadata": metadata}},
                    judge_report={
                        "verification_status": "not_performed",
                        "verification_method": "direct_model_no_retrieval_or_verifier",
                    },
                    errors=errors,
                    node_metadata={"direct": node_metadata},
                    config_snapshot=snapshot,
                    calls=sorted(llm.calls, key=lambda call: call["attempt"]),
                    events=[
                        StageEvent(sequence=1, node="direct", status="running"),
                        StageEvent(
                            sequence=2,
                            node="direct",
                            status="failed" if failed else "completed",
                            elapsed=duration,
                            duration=duration,
                            payload={"response": None if failed else response, "errors": errors},
                        ),
                    ],
                    duration=duration,
                )
                span.metadata = {"result_status": status, "error_count": len(errors)}
                span.outputs = {
                    "final_response": result.final_response,
                    "draft_response": result.draft_response,
                    "status": result.status,
                    "answer_status": result.answer_status,
                    "errors": errors,
                    "call_count": len(result.calls),
                    "duration": duration,
                }
                log_event(
                    "run.completed",
                    status=status,
                    duration_ms=round(duration * 1000, 3),
                    error_type=errors[0]["error_type"] if errors else None,
                )
                return result
        finally:
            llm.close()
