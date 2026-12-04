import base64
from io import BytesIO
from types import SimpleNamespace

import httpx
import pytest
from PIL import Image

from core.config import AppConfig, BudgetConfig
from core.evaluation_runtime import EvaluationGate, EvaluationPolicy, PacedLLMManager
from core.gateway import BudgetExceeded, LLMManager, StreamInterrupted
from core.images import encode_transport_image, validate_image
from core.model_errors import failure_info


@pytest.mark.parametrize(
    "error_type",
    [
        httpx.ReadError,
        httpx.WriteError,
        httpx.ConnectError,
        httpx.ReadTimeout,
        httpx.PoolTimeout,
        httpx.RemoteProtocolError,
    ],
)
def test_transport_diagnostics_and_retry_decision_agree_without_error_body(error_type):
    error = error_type("private SDK request body and credential")
    info = failure_info(error)
    assert info["error_code"] == "provider_unavailable"
    assert info["retryable"] is True
    assert LLMManager._retryable(error)
    assert "private" not in str(info)


@pytest.mark.parametrize(
    "error",
    [ValueError("bad request"), httpx.LocalProtocolError("bad"), httpx.UnsupportedProtocol("bad")],
)
def test_client_errors_are_not_retried_as_transport_failures(error):
    assert not LLMManager._retryable(error)
    assert failure_info(error)["retryable"] is False


def response():
    return SimpleNamespace(
        text="answer", candidates=[SimpleNamespace(finish_reason="STOP")], usage_metadata=None
    )


def test_transient_read_error_retries_once_and_retains_each_attempt(monkeypatch):
    attempts = []

    def generate(**kwargs):
        attempts.append(kwargs)
        if len(attempts) == 1:
            raise httpx.ReadError("private request")
        return response()

    manager = LLMManager(config=AppConfig(budget=BudgetConfig(transient_retries=1)), credentials={})
    monkeypatch.setattr(
        manager,
        "_client",
        lambda *args: SimpleNamespace(models=SimpleNamespace(generate_content=generate)),
    )
    monkeypatch.setattr("core.gateway.time.sleep", lambda delay: None)
    answer, metadata = manager.call_llm("question", agent_role="visual")
    assert answer == "answer" and len(attempts) == 2
    assert [call["status"] for call in manager.calls] == ["error", "success"]
    assert metadata["attempts"][0]["error_code"] == "provider_unavailable"
    assert metadata["attempts"][0]["retryable"] is True


def test_transport_retry_cannot_exceed_existing_call_budget(monkeypatch):
    manager = LLMManager(
        config=AppConfig(budget=BudgetConfig(max_llm_calls=1, transient_retries=1)), credentials={}
    )
    monkeypatch.setattr(manager, "_client", lambda *args: object())
    monkeypatch.setattr(
        manager, "_provider_call", lambda *args: (_ for _ in ()).throw(httpx.ReadError("failed"))
    )
    monkeypatch.setattr("core.gateway.time.sleep", lambda delay: None)
    with pytest.raises(BudgetExceeded):
        manager.call_llm("question")
    assert len(manager.calls) == 1


def test_image_payload_measurements_are_recorded_in_the_model_trace(monkeypatch):
    from contextlib import contextmanager

    spans = []

    @contextmanager
    def trace(*args, **kwargs):
        span = SimpleNamespace(metadata={}, outputs={})
        spans.append(span)
        yield span

    manager = LLMManager(config=AppConfig(), credentials={})
    monkeypatch.setattr("core.gateway.trace_operation", trace)
    monkeypatch.setattr(
        manager,
        "_client",
        lambda *args: SimpleNamespace(
            models=SimpleNamespace(generate_content=lambda **kw: response())
        ),
    )
    manager.call_llm("question", image=Image.new("RGB", (41, 27), "white"), agent_role="visual")
    assert spans[0].metadata["image_transport_mime"] == "image/png"
    assert spans[0].metadata["image_transport_bytes"] == manager.calls[0]["image_transport_bytes"]
    assert spans[0].metadata["image_encode_seconds"] >= 0


def test_evaluation_gate_keeps_existing_no_transient_retry_policy(monkeypatch):
    gate = EvaluationGate(EvaluationPolicy(request_spacing_seconds=0))
    manager = PacedLLMManager(gate=gate, config=AppConfig(), credentials={})
    monkeypatch.setattr(manager, "_client", lambda *args: object())
    monkeypatch.setattr(
        LLMManager,
        "_provider_call",
        lambda *args: (_ for _ in ()).throw(httpx.ReadError("private request")),
    )
    with pytest.raises(RuntimeError):
        manager.call_llm("question")
    assert manager.config.budget.transient_retries == 0
    assert gate.provider_calls == 1
    assert len(manager.calls) == 1
    assert manager.calls[0]["error_code"] == "provider_unavailable"


def policy(codec="png", limit=20_000_000):
    return SimpleNamespace(codec=codec, jpeg_quality=95, max_encoded_bytes=limit)


@pytest.mark.parametrize(
    "codec,format_name,mime", [("png", "PNG", "image/png"), ("jpeg", "JPEG", "image/jpeg")]
)
def test_transport_encoding_preserves_original_evidence_and_dimensions(codec, format_name, mime):
    image = Image.new("RGB", (41, 27), (130, 180, 200))
    image.info["original-metadata"] = "unchanged"
    original_pixels = image.tobytes()
    content, media_type = encode_transport_image(image, policy(codec))
    with Image.open(BytesIO(content)) as encoded:
        assert encoded.format == format_name
        assert encoded.size == image.size
        if codec == "png":
            assert encoded.tobytes() == original_pixels
    assert media_type == mime
    assert image.tobytes() == original_pixels
    assert image.info == {"original-metadata": "unchanged"}


def test_encoded_image_limit_is_enforced_before_request(monkeypatch):
    image = Image.new("RGB", (50, 40), "white")
    with pytest.raises(ValueError, match="transport"):
        encode_transport_image(image, policy(limit=10))


@pytest.mark.parametrize("provider", ["gemini", "openai"])
def test_provider_uses_explicit_image_mime_and_records_transport_metadata(monkeypatch, provider):
    captured = {}

    def create(**kwargs):
        captured.update(kwargs)
        if provider == "gemini":
            return response()
        return SimpleNamespace(
            choices=[
                SimpleNamespace(message=SimpleNamespace(content="answer"), finish_reason="stop")
            ],
            usage=None,
        )

    client = SimpleNamespace(
        models=SimpleNamespace(generate_content=create),
        chat=SimpleNamespace(completions=SimpleNamespace(create=create)),
    )
    config = AppConfig(image_transport={"codec": "jpeg", "jpeg_quality": 95})
    manager = LLMManager(config=config, credentials={})
    monkeypatch.setattr(manager, "_client", lambda *args: client)
    source = BytesIO()
    Image.new("RGB", (30, 20), "white").save(source, format="JPEG")
    canonical = validate_image(source.getvalue(), config)
    with Image.open(BytesIO(canonical)) as image:
        answer, metadata = manager.call_llm("question", image=image, preferred_provider=provider)
    assert answer == "answer"
    if provider == "gemini":
        image_part = captured["contents"][0].inline_data
        payload, mime = image_part.data, image_part.mime_type
    else:
        uri = captured["messages"][-1]["content"][1]["image_url"]["url"]
        prefix, encoded = uri.split(",", 1)
        assert prefix == "data:image/jpeg;base64"
        payload, mime = base64.b64decode(encoded), "image/jpeg"
    assert mime == "image/jpeg"
    assert metadata["image_transport_bytes"] == len(payload)
    assert metadata["image_transport_mime"] == mime
    assert metadata["image_encode_seconds"] >= 0
    with Image.open(BytesIO(canonical)) as stored:
        assert stored.format == "PNG"
    with Image.open(BytesIO(payload)) as sent:
        assert sent.format == "JPEG" and sent.size == (30, 20)


def test_following_text_only_request_does_not_reuse_image_metadata(monkeypatch):
    client = SimpleNamespace(models=SimpleNamespace(generate_content=lambda **kwargs: response()))
    manager = LLMManager(config=AppConfig(), credentials={})
    monkeypatch.setattr(manager, "_client", lambda *args: client)
    manager.call_llm("image question", image=Image.new("RGB", (2, 2)))
    _, metadata = manager.call_llm("text question")
    assert "image_transport_bytes" not in metadata


def test_interrupted_stream_records_transport_failure_without_restarting(monkeypatch):
    starts = []

    def generate(**kwargs):
        starts.append(1)
        yield SimpleNamespace(text="partial", usage_metadata=None)
        raise httpx.ReadError("private request")

    client = SimpleNamespace(models=SimpleNamespace(generate_content_stream=generate))
    manager = LLMManager(config=AppConfig(), credentials={})
    monkeypatch.setattr(manager, "_client", lambda *args: client)
    stream = manager.stream_llm("q", agent_role="visual")
    assert next(stream) == "partial"
    with pytest.raises(StreamInterrupted):
        next(stream)
    assert starts == [1]
    assert manager.calls[0]["error_code"] == "provider_unavailable"
    assert manager.calls[0]["retryable"] is True
