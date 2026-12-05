"""Explicit provider routing and bounded calls; no credentials in run metadata."""

import base64
import hashlib
import json
import logging
import os
import re
import threading
import time
from pathlib import Path

from dotenv import load_dotenv

from core.config import AppConfig, load_config
from core.images import encode_transport_image, transport_image_size
from core.model_errors import (
    ModelResponseError,
    TruncatedModelResponse,
    enum_name,
    failure_info,
    is_retryable_provider_error,
    validate_response,
)
from core.observability import token_usage, trace_operation
from core.runtime_logging import log_event
from core.trace_content import image_info


class BudgetExceeded(RuntimeError):
    pass


class StreamInterrupted(RuntimeError):
    pass


class LLMManager:
    def preflight(self, roles=None, *, force=False):
        from core.preflight import MANDATORY_ROLES, check_roles

        return check_roles(self, roles or MANDATORY_ROLES, force=force)

    def __init__(self, gemini_api_key=None, openai_api_key=None, *, config=None, credentials=None):
        if credentials is None:
            load_dotenv()
        self.config: AppConfig = config or load_config()
        self._credentials = dict(os.environ if credentials is None else credentials)
        for name, key in (("GEMINI_API_KEY", gemini_api_key), ("OPENAI_API_KEY", openai_api_key)):
            if key is not None:
                self._credentials[name] = key
        self._clients = {}
        self._lock = threading.RLock()
        self._started = time.monotonic()
        self.calls = []
        self._attempt_count = 0
        self.cancel_check = None
        self.attempt_observer = None
        self._transport_local = threading.local()

    def for_run(self, *, benchmark=False):
        config = self.config.model_copy(deep=True)
        if benchmark:
            config = config.model_copy(update={"fallback_providers": []})
        return LLMManager(config=config, credentials=self._credentials)

    def _vertex_enabled(self) -> bool:
        raw = self._credentials.get("GEMINI_USE_VERTEX", "").strip().lower()
        return raw in {"1", "true", "yes", "on"}

    def _resolve_vertex_config(self) -> tuple[str, str, str, str]:
        """Return (project, location, credentials_path, credentials_json) for Vertex AI."""
        project = (
            self._credentials.get("VERTEX_PROJECT", "").strip()
            or self._credentials.get("GOOGLE_CLOUD_PROJECT", "").strip()
        )
        location = (
            self._credentials.get("VERTEX_LOCATION", "").strip()
            or self._credentials.get("GOOGLE_CLOUD_LOCATION", "").strip()
            or "global"
        )
        credentials_json = self._credentials.get("VERTEX_CREDENTIALS_JSON", "").strip()
        credentials_path = (
            self._credentials.get("VERTEX_CREDENTIALS_PATH", "").strip()
            or self._credentials.get("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
        )
        if credentials_path and not Path(credentials_path).is_absolute():
            repo_candidate = Path(__file__).resolve().parents[1] / credentials_path
            if repo_candidate.is_file():
                credentials_path = str(repo_candidate)
        if not project:
            info = self._read_vertex_sa_info(credentials_path, credentials_json)
            if isinstance(info, dict):
                project = str(info.get("project_id") or "").strip()
        return project, location, credentials_path, credentials_json

    @staticmethod
    def _read_vertex_sa_info(credentials_path: str, credentials_json: str) -> dict | None:
        if credentials_json:
            try:
                data = json.loads(credentials_json)
                return data if isinstance(data, dict) else None
            except ValueError as exc:
                raise ValueError(
                    "VERTEX_CREDENTIALS_JSON không phải JSON service account hợp lệ."
                ) from exc
        if credentials_path:
            path = Path(credentials_path)
            if not path.is_file():
                raise ValueError(f"Không tìm thấy file Vertex service account: {credentials_path}")
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                return data if isinstance(data, dict) else None
            except ValueError as exc:
                raise ValueError(
                    f"File Vertex service account không phải JSON hợp lệ: {credentials_path}"
                ) from exc
        return None

    @classmethod
    def _load_vertex_credentials(cls, credentials_path: str, credentials_json: str):
        info = cls._read_vertex_sa_info(credentials_path, credentials_json)
        if info is None:
            return None
        from google.oauth2 import service_account

        try:
            return service_account.Credentials.from_service_account_info(
                info, scopes=["https://www.googleapis.com/auth/cloud-platform"]
            )
        except Exception as exc:
            raise ValueError("Service account JSON cho Vertex AI không hợp lệ.") from exc

    def _binding(self, role, preferred_provider):
        binding = self.config.roles.get(role)
        provider = binding.provider if binding else preferred_provider
        pc = self.config.providers[provider]
        if provider == "gemini" and self._vertex_enabled():
            try:
                project, location, creds_path, creds_json = self._resolve_vertex_config()
            except ValueError:
                return (provider, (binding.model if binding else None) or pc.model, "", False)
            if not project:
                return (provider, (binding.model if binding else None) or pc.model, "", False)
            cred_tag = hashlib.sha256(
                f"{project}\0{location}\0{creds_path}\0{bool(creds_json)}".encode()
            ).hexdigest()[:16]
            return (
                provider,
                (binding.model if binding else None) or pc.model,
                f"vertex:{project}:{location}:{cred_tag}",
                False,
            )
        dedicated_env = binding.api_key_env if binding else None
        legacy_env = f"{role.upper()}_API_KEY" if role else ""
        key = self._credentials.get(dedicated_env or legacy_env, "").strip()
        return (
            provider,
            (binding.model if binding else None) or pc.model,
            key or self._credentials.get(pc.api_key_env, "").strip(),
            bool(key),
        )

    def get_status(self):
        roles = {}
        for role in self.config.roles:
            provider, model, key, dedicated = self._binding(role, "gemini")
            pc = self.config.providers[provider]
            endpoint = provider != "gpu" or bool(self._credentials.get(pc.base_url_env or ""))
            roles[role] = {
                "provider": provider,
                "model": model,
                "configured": bool(key) and endpoint,
                "dedicated": dedicated,
            }
        missing = [
            r
            for r, value in roles.items()
            if not value["configured"] and (r != "generation" or self.config.enable_generation)
        ]
        return {
            "ready": not missing,
            "missing_roles": missing,
            "roles": roles,
            "description": "Đã cấu hình không đồng nghĩa đã kiểm tra kết nối.",
        }

    def _client(self, provider, model, key):
        pc = self.config.providers[provider]
        base_url = self._credentials.get(pc.base_url_env or "", "").strip()
        if not key or (provider == "gpu" and not base_url):
            raise ValueError(f"Thiếu cấu hình credential/endpoint cho {provider}.")
        cache_key = (provider, model, key, base_url)
        with self._lock:
            if cache_key not in self._clients:
                if provider == "gemini":
                    from google import genai
                    from google.genai import types

                    http_options = types.HttpOptions(
                        timeout=int(self.config.budget.request_timeout_seconds * 1000),
                        retry_options=types.HttpRetryOptions(attempts=1),
                    )
                    if self._vertex_enabled() and key.startswith("vertex:"):
                        project, location, creds_path, creds_json = self._resolve_vertex_config()
                        if not project:
                            raise ValueError("Thiếu VERTEX_PROJECT cho kết nối Vertex AI.")
                        credentials = self._load_vertex_credentials(creds_path, creds_json)
                        client = genai.Client(
                            vertexai=True,
                            project=project,
                            location=location,
                            credentials=credentials,
                            http_options=http_options,
                        )
                    else:
                        client = genai.Client(
                            api_key=key,
                            http_options=http_options,
                        )
                else:
                    from openai import OpenAI

                    client = OpenAI(
                        api_key=key,
                        base_url=base_url or None,
                        max_retries=0,
                        timeout=self.config.budget.request_timeout_seconds,
                    )
                self._clients[cache_key] = client
            return self._clients[cache_key]

    def close(self):
        with self._lock:
            for client in self._clients.values():
                client.close()
            self._clients.clear()

    def remaining_seconds(self):
        return self.config.budget.deadline_seconds - (time.monotonic() - self._started)

    def _admit(self):
        if self.cancel_check:
            self.cancel_check()
        with self._lock:
            if self.remaining_seconds() <= 0:
                raise BudgetExceeded("Đã hết thời gian của lượt xử lý.")
            if self._attempt_count >= self.config.budget.max_llm_calls:
                raise BudgetExceeded("Đã hết ngân sách gọi model.")
            self._attempt_count += 1
            return self._attempt_count

    @staticmethod
    def _retryable(exc):
        return is_retryable_provider_error(exc)

    def _transport_image(self, image):
        started = time.monotonic()
        content, media_type = encode_transport_image(image, self.config.image_transport)
        width, height = transport_image_size(image, self.config.image_transport)
        self._transport_local.metadata = {
            "image_transport_width": width,
            "image_transport_height": height,
            "image_transport_bytes": len(content),
            "image_transport_mime": media_type,
            "image_encode_seconds": time.monotonic() - started,
        }
        return content, media_type

    def _record(self, record, *, error=None):
        record.update(getattr(self._transport_local, "metadata", {}))
        with self._lock:
            self.calls.append(record)
        self._notify_attempt(record, required=False)
        log_event(
            "model." + record["status"],
            level=logging.ERROR if record["status"] == "error" else logging.INFO,
            error=error,
            **{k: v for k, v in record.items() if k != "usage"},
            duration_ms=round(record.get("duration", 0) * 1000, 3),
            **token_usage(record.get("usage"), record.get("actual_provider")),
        )

    def _notify_attempt(self, record, *, required):
        if self.attempt_observer:
            try:
                self.attempt_observer(dict(record))
            except Exception as exc:
                log_event(
                    "model.persistence_failed",
                    level=logging.ERROR,
                    error=exc,
                    attempt=record["attempt"],
                )
                if required:
                    # Refuse a paid request if its start cannot be recorded durably.
                    raise

    def _provider_call(
        self,
        provider,
        client,
        model,
        prompt,
        system_instruction,
        image,
        temperature,
        json_output,
        response_schema,
        options=None,
    ):
        options = options or {}
        output_limit = options.get("max_output_tokens", self.config.budget.max_output_tokens)
        timeout = min(self.config.budget.request_timeout_seconds, self.remaining_seconds())
        if provider == "gemini":
            from google.genai import types

            image_parts = []
            if image is not None:
                images = image if isinstance(image, (list, tuple)) else [image]
                for img_item in images:
                    encoded_image, media_type = self._transport_image(img_item)
                    image_parts.append(
                        types.Part.from_bytes(data=encoded_image, mime_type=media_type)
                    )
            kwargs = {
                "temperature": temperature,
                "system_instruction": system_instruction,
                "max_output_tokens": output_limit,
                "http_options": types.HttpOptions(timeout=max(1, int(timeout * 1000))),
            }
            if json_output:
                kwargs["response_mime_type"] = "application/json"
            if response_schema:
                kwargs["response_json_schema"] = provider_json_schema(
                    response_schema, self.config.providers[provider].json_schema_mode
                )
            if options.get("thinking_level"):
                kwargs["thinking_config"] = types.ThinkingConfig(
                    thinking_level=options["thinking_level"]
                )
            if options.get("google_search"):
                kwargs["tools"] = [types.Tool(google_search=types.GoogleSearch())]
            response = client.models.generate_content(
                model=model,
                contents=[*image_parts, prompt] if image_parts else [prompt],
                config=types.GenerateContentConfig(**kwargs),
            )
            resolved = getattr(response, "model_version", None)
            if isinstance(resolved, str) and resolved:
                self._transport_local.metadata["response_model_version"] = resolved[:200]
            if options.get("google_search") and response.candidates:
                gm = getattr(response.candidates[0], "grounding_metadata", None)
                chunks = getattr(gm, "grounding_chunks", None) or []
                g_sources = []
                for chunk in chunks[:8]:
                    web = getattr(chunk, "web", None)
                    if web is not None:
                        g_sources.append(
                            {
                                "title": getattr(web, "title", "") or "",
                                "uri": getattr(web, "uri", "") or "",
                            }
                        )
                if g_sources:
                    self._transport_local.metadata["grounding_sources"] = g_sources
            usage = (
                response.usage_metadata.model_dump(mode="json") if response.usage_metadata else None
            )
            finish = (
                enum_name(response.candidates[0].finish_reason) if response.candidates else None
            )
            block = enum_name(
                getattr(getattr(response, "prompt_feedback", None), "block_reason", None)
            )
            try:
                text = response.text or ""
            except ValueError:
                text = ""  # Preserve finish/usage even when the SDK cannot extract a text part.
        else:
            content = prompt
            if image:
                encoded_image, media_type = self._transport_image(image)
                encoded = base64.b64encode(encoded_image).decode()
                content = [
                    {"type": "text", "text": prompt},
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{media_type};base64,{encoded}"},
                    },
                ]
            messages = [{"role": "user", "content": content}]
            if system_instruction:
                messages.insert(0, {"role": "system", "content": system_instruction})
            kwargs = {
                "model": model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": output_limit,
                "timeout": timeout,
            }
            if json_output:
                kwargs["response_format"] = {"type": "json_object"}
            response = client.chat.completions.create(**kwargs)
            resolved = getattr(response, "model", None)
            if isinstance(resolved, str) and resolved:
                self._transport_local.metadata["response_model_version"] = resolved[:200]
            usage = response.usage.model_dump(mode="json") if response.usage else None
            text = response.choices[0].message.content or "" if response.choices else ""
            finish = response.choices[0].finish_reason if response.choices else None
            block = None
        validate_response(text, usage, finish, block)
        return text, usage, finish

    def call_llm(
        self,
        prompt,
        system_instruction=None,
        image=None,
        preferred_provider="gemini",
        temperature=0.3,
        json_output=False,
        agent_role=None,
        response_schema=None,
        google_search=False,
    ):
        requested, requested_model, requested_key, dedicated = self._binding(
            agent_role, preferred_provider
        )
        providers = [requested, *[p for p in self.config.fallback_providers if p != requested]]
        attempts = []
        last_error = None
        binding = self.config.roles.get(agent_role)
        initial_limit = (
            binding.max_output_tokens if binding else None
        ) or self.config.budget.max_output_tokens
        for provider in providers:
            pc = self.config.providers[provider]
            if image is not None and not pc.supports_images:
                if provider != requested:
                    continue
                raise ValueError(f"Provider {provider} không hỗ trợ ảnh theo cấu hình.")
            if json_output and not pc.supports_json:
                if provider != requested:
                    continue
                raise ValueError(f"Provider {provider} không hỗ trợ JSON theo cấu hình.")
            model = requested_model if provider == requested else pc.model
            key = (
                requested_key
                if provider == requested
                else self._credentials.get(pc.api_key_env, "")
            )
            output_limit = initial_limit
            transient_count, truncation_count = 0, 0
            for retry in range(
                self.config.budget.transient_retries + self.config.budget.truncation_retries + 1
            ):
                attempt = self._admit()
                self._transport_local.metadata = {}
                start = time.monotonic()
                record = {
                    "attempt": attempt,
                    "agent_role": agent_role or "general",
                    "actual_provider": provider,
                    "model_used": model,
                    "usage": None,
                    "retry": retry,
                    "fallback_used": provider != requested,
                    "started_at": time.time(),
                    "status": "running",
                    "max_output_tokens": output_limit,
                }
                self._notify_attempt(record, required=True)
                log_event("model.started", **{k: v for k, v in record.items() if k != "usage"})
                try:
                    with trace_operation(
                        f"model.{agent_role or 'general'}",
                        "llm",
                        metadata={
                            "agent_role": agent_role or "general",
                            "actual_provider": provider,
                            "ls_provider": "google_genai" if provider == "gemini" else "openai",
                            "ls_model_name": model,
                            "ls_model_type": "chat",
                            "attempt": attempt,
                            "retry": retry,
                            "fallback_used": provider != requested,
                            "max_output_tokens": output_limit,
                        },
                        inputs={
                            "prompt": prompt,
                            "system_instruction": system_instruction,
                            "image_info": image_info(image[0] if isinstance(image, (list, tuple)) and image else image),
                            "max_output_tokens": output_limit,
                        },
                    ) as span:
                        client = self._client(provider, model, key)
                        try:
                            text, usage, finish = self._provider_call(
                                provider,
                                client,
                                model,
                                prompt,
                                system_instruction,
                                image,
                                temperature,
                                json_output,
                                response_schema,
                                {
                                    "max_output_tokens": output_limit,
                                    "thinking_level": binding.thinking_level if binding else None,
                                    "google_search": google_search,
                                },
                            )
                        except ModelResponseError as exc:
                            span.metadata.update(exc.diagnostics)
                            span.outputs = {
                                "status": "error",
                                **exc.diagnostics,
                                "response": exc.partial_response,
                                "usage_metadata": token_usage(exc.usage, provider),
                            }
                            raise
                        except Exception as exc:
                            diagnostic = failure_info(exc, role=agent_role)
                            span.metadata.update(diagnostic)
                            span.outputs = {
                                "status": "error",
                                "error_type": type(exc).__name__,
                                **diagnostic,
                            }
                            raise
                        finally:
                            span.metadata.update(getattr(self._transport_local, "metadata", {}))
                        span.outputs = {
                            "status": "success",
                            "response": text,
                            "finish_reason": finish,
                            "response_has_text": bool(text.strip()),
                            "usage_metadata": token_usage(usage, provider),
                        }
                    record.update(
                        status="success",
                        usage=usage,
                        finish_reason=finish,
                        response_has_text=bool(text.strip()),
                        duration=time.monotonic() - start,
                        finished_at=time.time(),
                    )
                    self._record(record)
                    return text, {
                        **record,
                        "requested_provider": requested,
                        "dedicated_key": dedicated and provider == requested,
                        "fallback_used": provider != requested,
                        "attempts": [*attempts, record],
                    }
                except Exception as exc:
                    record.update(failure_info(exc, role=agent_role))
                    if isinstance(exc, ModelResponseError):
                        record.update(exc.diagnostics, usage=exc.usage)
                    # Exception text can contain request data or credentials.
                    record.update(
                        status="error",
                        error_type=type(exc).__name__,
                        duration=time.monotonic() - start,
                        finished_at=time.time(),
                    )
                    self._record(record, error=exc)
                    attempts.append(record)
                    last_error = exc
                    if isinstance(exc, TruncatedModelResponse):
                        ceiling = max(initial_limit, self.config.budget.max_output_tokens_ceiling)
                        larger = min(ceiling, output_limit * 2)
                        if (
                            truncation_count < self.config.budget.truncation_retries
                            and larger > output_limit
                        ):
                            truncation_count += 1
                            output_limit = larger
                            log_event(
                                "model.output_limit_retry",
                                attempt=attempt,
                                max_output_tokens=larger,
                                agent_role=agent_role,
                            )
                            continue
                        raise
                    if not self._retryable(exc):
                        raise
                    if transient_count < self.config.budget.transient_retries:
                        time.sleep(min(0.25 * 2**transient_count, max(0, self.remaining_seconds())))
                        transient_count += 1
                        continue
                    break
        raise RuntimeError("Các provider tạm thời không khả dụng.") from last_error

    def stream_llm(
        self,
        prompt,
        system_instruction=None,
        image=None,
        preferred_provider="gemini",
        temperature=0.3,
        typing_delay=0,
        agent_role=None,
    ):
        """Legacy draft stream; interrupted output is never concatenated with a retry."""
        provider, model, key, _ = self._binding(agent_role, preferred_provider)
        if image is not None and not self.config.providers[provider].supports_images:
            raise ValueError(f"Provider {provider} không hỗ trợ ảnh theo cấu hình.")
        if provider != "gemini":
            text, _ = self.call_llm(
                prompt,
                system_instruction,
                image,
                preferred_provider,
                temperature,
                agent_role=agent_role,
            )
            yield text
            return
        attempt = self._admit()
        self._transport_local.metadata = {}
        emitted = False
        stream_error = None
        pieces = []
        binding = self.config.roles.get(agent_role)
        output_limit = (
            binding.max_output_tokens if binding else None
        ) or self.config.budget.max_output_tokens
        start = time.monotonic()
        record = {
            "attempt": attempt,
            "agent_role": agent_role or "general",
            "actual_provider": provider,
            "model_used": model,
            "usage": None,
            "started_at": time.time(),
            "retry": 0,
            "fallback_used": False,
            "max_output_tokens": output_limit,
        }
        self._notify_attempt({**record, "status": "running"}, required=True)
        log_event("model.started", **{k: v for k, v in record.items() if k != "usage"})
        with trace_operation(
            f"model.{agent_role or 'general'}.stream",
            "llm",
            metadata={
                "agent_role": agent_role or "general",
                "actual_provider": provider,
                "ls_provider": "google_genai",
                "ls_model_name": model,
                "ls_model_type": "chat",
                "attempt": attempt,
            },
            inputs={
                "prompt": prompt,
                "system_instruction": system_instruction,
                "image_info": image_info(image),
                "max_output_tokens": output_limit,
            },
        ) as span:
            try:
                client = self._client(provider, model, key)
                from google.genai import types

                contents = [prompt]
                if image:
                    encoded_image, media_type = self._transport_image(image)
                    contents = [
                        types.Part.from_bytes(data=encoded_image, mime_type=media_type),
                        prompt,
                    ]
                response = client.models.generate_content_stream(
                    model=model,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        temperature=temperature,
                        max_output_tokens=output_limit,
                        thinking_config=types.ThinkingConfig(thinking_level=binding.thinking_level)
                        if binding and binding.thinking_level
                        else None,
                        http_options=types.HttpOptions(
                            timeout=max(
                                1,
                                int(
                                    min(
                                        self.remaining_seconds(),
                                        self.config.budget.request_timeout_seconds,
                                    )
                                    * 1000
                                ),
                            )
                        ),
                    ),
                )
                for chunk in response:
                    resolved = getattr(chunk, "model_version", None)
                    if isinstance(resolved, str) and resolved:
                        self._transport_local.metadata["response_model_version"] = resolved[:200]
                    if getattr(chunk, "usage_metadata", None):
                        record["usage"] = chunk.usage_metadata.model_dump(mode="json")
                    candidates = getattr(chunk, "candidates", [])
                    if candidates and candidates[0].finish_reason:
                        record["finish_reason"] = enum_name(candidates[0].finish_reason)
                    if chunk.text:
                        emitted = True
                        pieces.append(chunk.text)
                        yield chunk.text
                validate_response("".join(pieces), record["usage"], record.get("finish_reason"))
                record["status"] = "success"
            except Exception as exc:
                stream_error = exc
                if isinstance(exc, ModelResponseError):
                    record.update(exc.diagnostics)
                record.update(failure_info(exc, role=agent_role))
                record.update(status="error", error_type=type(exc).__name__)
                if emitted:
                    raise StreamInterrupted(
                        "Stream gián đoạn; bỏ bản nháp trước khi thử lại."
                    ) from exc
                raise
            finally:
                span.metadata.update(getattr(self._transport_local, "metadata", {}))
                record["response_has_text"] = emitted
                record["duration"] = time.monotonic() - start
                record["finished_at"] = time.time()
                record.setdefault("status", "cancelled")
                self._record(record, error=stream_error)
                span.outputs = {
                    "status": record["status"],
                    "response": "".join(pieces),
                    "finish_reason": record.get("finish_reason"),
                    "response_has_text": emitted,
                    "error_code": record.get("error_code"),
                    "usage_metadata": token_usage(record["usage"], provider),
                }


def provider_json_schema(model, mode="full"):
    """Reduce Gemini grammar branching; backend Pydantic constraints remain unchanged."""
    schema = model.model_json_schema()

    def compact(value):
        if isinstance(value, dict):
            return {k: compact(v) for k, v in value.items() if k not in {"maxItems", "maxLength"}}
        if isinstance(value, list):
            return [compact(item) for item in value]
        return value

    return compact(schema) if mode == "compact" else schema


def safe_extract_json(text: str) -> dict:
    """Decode one JSON object; malformed/scalar outputs are explicit failures."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Phản hồi JSON trống.")
    stripped = text.strip()
    match = re.fullmatch(r"```(?:json)?\s*([\s\S]*?)\s*```", stripped)
    if match:
        stripped = match.group(1)
    result = json.loads(stripped)
    if not isinstance(result, dict):
        raise ValueError("Phản hồi phải là một JSON object.")
    return result
