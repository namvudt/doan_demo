"""Evaluation-only pacing shared by every role and run in one batch process."""

import threading
import time
from datetime import timezone
from email.utils import parsedate_to_datetime
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from core.gateway import BudgetExceeded, LLMManager
from core.model_errors import failure_info, is_retryable_provider_error


class EvaluationPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_spacing_seconds: float = Field(default=30, ge=0, le=600)
    case_spacing_seconds: float = Field(default=60, ge=0, le=3600)
    quota_cooldown_seconds: float = Field(default=90, ge=1, le=86400)
    max_cases: int = Field(default=3, ge=1, le=100)
    max_provider_calls: int = Field(default=24, ge=1, le=1000)
    fallback_api_key_env: str | None = Field(default=None, pattern=r"^[A-Z][A-Z0-9_]*$")
    high_demand_backoff_seconds: float = Field(default=60, ge=1, le=3600)
    max_consecutive_failures: int = Field(default=3, ge=1, le=20)
    transient_retries: int = Field(default=0, ge=0, le=2)
    transient_backoff_seconds: float = Field(default=10, ge=0, le=600)


class EvaluationPaused(RuntimeError):
    """No more provider requests may be sent by this batch."""


def retry_after_seconds(error, now):
    """Read structured retry hints only; never persist raw provider exception text."""
    delays = []
    headers = getattr(getattr(error, "response", None), "headers", {}) or {}
    value = headers.get("retry-after") or headers.get("Retry-After")
    if value:
        try:
            delays.append(float(value))
        except (ValueError, TypeError):
            try:
                parsed = parsedate_to_datetime(value)
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)
                delays.append(parsed.timestamp() - now)
            except (ValueError, TypeError, OverflowError):
                pass
    payload = getattr(error, "response_json", None)
    if isinstance(payload, dict) and isinstance(payload.get("error"), dict):
        details = payload["error"].get("details", [])
        for detail in details if isinstance(details, list) else []:
            if isinstance(detail, dict) and str(detail.get("@type", "")).endswith("RetryInfo"):
                value = detail.get("retryDelay")
                try:
                    if isinstance(value, str) and value.endswith("s"):
                        delays.append(float(value[:-1]))
                    elif isinstance(value, dict):
                        delays.append(float(value.get("seconds", 0)))
                except (ValueError, TypeError):
                    pass
    return max([0, *[delay for delay in delays if 0 <= delay < float("inf")]])


class EvaluationGate:
    def __init__(self, policy, *, monotonic=time.monotonic, wall=time.time, sleep=time.sleep):
        self.policy = policy
        self.monotonic, self.wall, self.sleep = monotonic, wall, sleep
        self._lock = threading.RLock()
        self._next_start = 0.0
        self.provider_calls = 0
        self.stop_reason = None
        self.retry_not_before = None
        self.request_start_times = []
        self.on_change = None
        self.credential_slot = "primary"
        self.provider_events = []
        self.failure_streak = 0

    def snapshot(self):
        with self._lock:
            return {
                "provider_calls": self.provider_calls,
                "provider_generation_requests": sum(
                    event.get("kind", "generation") == "generation"
                    for event in self.provider_events
                ),
                "provider_metadata_requests": sum(
                    event.get("kind") == "model_metadata" for event in self.provider_events
                ),
                "stop_reason": self.stop_reason,
                "retry_not_before": self.retry_not_before,
                "request_start_times": list(self.request_start_times),
                "credential_slot": self.credential_slot,
                "provider_events": [dict(event) for event in self.provider_events],
                "failure_streak": self.failure_streak,
            }

    def defer(self, seconds):
        with self._lock:
            self._next_start = max(self._next_start, self.monotonic() + seconds)

    def request(
        self,
        callback,
        *,
        remaining_seconds,
        cancel_check=None,
        call_id=None,
        slot="primary",
        kind="generation",
        pause_on_429=True,
    ):
        # Hold the lock through the request: graph branches cannot overlap generation.
        with self._lock:
            if self.stop_reason:
                raise EvaluationPaused("Evaluation batch is paused")
            if self.provider_calls >= self.policy.max_provider_calls:
                self.stop_reason = "provider_call_budget"
                raise EvaluationPaused("Evaluation provider-call budget exhausted")
            while self.monotonic() < self._next_start:
                wait = self._next_start - self.monotonic()
                if remaining_seconds() <= wait:
                    raise BudgetExceeded("Evaluation pacing exceeds remaining run deadline")
                if cancel_check:
                    cancel_check()
                self.sleep(min(wait, 1.0))
            if cancel_check:
                cancel_check()
            if remaining_seconds() <= 0:
                raise BudgetExceeded("Evaluation run deadline exhausted")
            self.provider_calls += 1
            self._next_start = self.monotonic() + self.policy.request_spacing_seconds
            self.request_start_times.append(self.wall())
            event = {
                "request": self.provider_calls,
                "call_id": call_id,
                "kind": kind,
                "credential_slot": slot,
                "started_at": self.wall(),
                "status": "running",
            }
            self.provider_events.append(event)
            if self.on_change:
                self.on_change()
            try:
                result = callback()
                event.update(status="success", finished_at=self.wall())
                if self.on_change:
                    self.on_change()
                return result
            except Exception as error:
                code = getattr(error, "status_code", None) or getattr(error, "code", None)
                event.update(status="error", finished_at=self.wall())
                if isinstance(code, int) and 100 <= code <= 599:
                    event["provider_status_code"] = code
                if str(code) == "429" and pause_on_429:
                    self.stop_reason = "provider_429"
                    self.retry_not_before = self.wall() + max(
                        self.policy.quota_cooldown_seconds,
                        retry_after_seconds(error, self.wall()),
                    )
                    if self.on_change:
                        self.on_change()
                raise


class PacedLLMManager(LLMManager):
    def __init__(self, *, gate, config, credentials=None):
        if config.parallel_workers < 2:
            raise ValueError("Evaluation streaming requires at least two graph workers")
        config = config.model_copy(
            deep=True,
            update={
                "fallback_providers": [],
                "budget": config.budget.model_copy(update={"transient_retries": 0}),
            },
        )
        super().__init__(config=config, credentials=credentials)
        self.gate = gate
        self._evaluation_local = threading.local()

    def for_run(self, *, benchmark=False):
        config = self.config.model_copy(deep=True)
        return PacedLLMManager(gate=self.gate, config=config, credentials=self._credentials)

    def _binding(self, role, preferred_provider):
        provider, model, key, dedicated = super()._binding(role, preferred_provider)
        backup = self._credentials.get(self.gate.policy.fallback_api_key_env or "", "").strip()
        if provider == "gemini" and self.gate.credential_slot == "fallback" and backup:
            return provider, model, backup, False
        return provider, model, key, dedicated

    def _provider_call(self, *args, **kwargs):
        # Keep credential choice, 503 handling and cooldown atomic across graph threads.
        with self.gate._lock:
            return self._paced_provider_call(*args, **kwargs)

    def _gemini_fallback_key(self, provider: str) -> str:
        if provider != "gemini" or self._vertex_enabled():
            return ""
        return self._credentials.get(self.gate.policy.fallback_api_key_env or "", "").strip()

    def _paced_provider_call(self, *args, **kwargs):
        call = super()._provider_call
        provider, _, model = args[:3]
        identifier = str(uuid4())
        self._evaluation_local.call_id = identifier
        backup = self._gemini_fallback_key(provider)

        def invoke(slot):
            params = list(args)
            if slot == "fallback" and provider == "gemini" and backup:
                params[1] = self._client(provider, model, backup)
            return call(*params, **kwargs)

        return self._paced_request(provider, invoke, identifier=identifier)

    def _preflight_probe(self, provider, model, credential):
        from core.preflight import probe_model_metadata

        backup = self._gemini_fallback_key(provider)

        def invoke(slot):
            key = backup if slot == "fallback" and provider == "gemini" and backup else credential
            return probe_model_metadata(
                self,
                provider,
                model,
                key,
                timeout=min(self.config.preflight_timeout_seconds, self.remaining_seconds()),
            )

        # Metadata has the same pacing, recovery, cancellation and batch request
        # budget as generation. It never consumes a logical generation attempt.
        with self.gate._lock:
            return self._paced_request(
                provider, invoke, identifier=str(uuid4()), kind="model_metadata"
            )

    def _paced_request(self, provider, callback, *, identifier, kind="generation"):
        backup = self._gemini_fallback_key(provider)

        def invoke(slot):
            return self.gate.request(
                lambda: callback(slot),
                remaining_seconds=self.remaining_seconds,
                cancel_check=self.cancel_check,
                call_id=identifier,
                slot=slot,
                kind=kind,
                pause_on_429=not self._vertex_enabled(),
            )

        slot = self.gate.credential_slot if (provider == "gemini" and backup) else "primary"
        transient_count = 0
        while True:
            try:
                return invoke(slot)
            except Exception as error:
                code = getattr(error, "status_code", None) or getattr(error, "code", None)
                if str(code) == "503" and provider == "gemini" and backup and slot == "primary":
                    delay = max(
                        self.gate.policy.high_demand_backoff_seconds,
                        retry_after_seconds(error, self.gate.wall()),
                    )
                    self.gate.credential_slot = slot = "fallback"
                    self.gate.defer(delay)
                    continue
                # A quota failure always pauses on AI Studio API keys. On Vertex AI,
                # HTTP 429 is typically a brief Dynamic Shared Quota spike, so allow
                # bounded transient retries before pausing the batch.
                allow_429_retry = self._vertex_enabled() and str(code) == "429"
                if (
                    (str(code) != "429" or allow_429_retry)
                    and not self.gate.stop_reason
                    and transient_count < self.gate.policy.transient_retries
                    and is_retryable_provider_error(error)
                ):
                    transient_count += 1
                    self.gate.defer(
                        max(
                            self.gate.policy.transient_backoff_seconds
                            * (2 ** (transient_count - 1)),
                            self.gate.policy.high_demand_backoff_seconds
                            if str(code) == "503"
                            else 0,
                            retry_after_seconds(error, self.gate.wall()),
                        )
                    )
                    continue
                self._pause_provider_error(error)
                raise

    def _pause_provider_error(self, error):
        if self.gate.stop_reason:
            return
        code = getattr(error, "status_code", None) or getattr(error, "code", None)
        diagnostic = failure_info(error)
        if str(code) == "429":
            self.gate.stop_reason = "provider_429"
            self.gate.retry_not_before = self.gate.wall() + max(
                self.gate.policy.quota_cooldown_seconds,
                retry_after_seconds(error, self.gate.wall()),
            )
        elif str(code) == "503":
            self.gate.stop_reason = "provider_503"
            self.gate.retry_not_before = self.gate.wall() + max(
                self.gate.policy.high_demand_backoff_seconds,
                retry_after_seconds(error, self.gate.wall()),
            )
        elif self.gate.credential_slot == "fallback" and str(code) in {"400", "401", "403"}:
            self.gate.stop_reason = "fallback_credential_rejected"
        elif diagnostic.get("error_category") == "configuration":
            self.gate.stop_reason = "model_configuration"
        elif is_retryable_provider_error(error):
            self.gate.stop_reason = "provider_unavailable"
            self.gate.retry_not_before = self.gate.wall() + max(
                self.gate.policy.transient_backoff_seconds,
                retry_after_seconds(error, self.gate.wall()),
            )
        if self.gate.stop_reason and self.gate.on_change:
            self.gate.on_change()

    def _record(self, record, *, error=None):
        identifier = getattr(self._evaluation_local, "call_id", None)
        events = [dict(e) for e in self.gate.provider_events if e.get("call_id") == identifier]
        record["credential_fallback_used"] = any(e["credential_slot"] == "fallback" for e in events)
        record["credential_attempts"] = events
        return super()._record(record, error=error)
