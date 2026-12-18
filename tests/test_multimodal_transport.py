import base64
import json
from io import BytesIO
from types import SimpleNamespace

import pytest
from PIL import Image

from core.config import AppConfig, BudgetConfig, ProviderConfig, RoleConfig
from core.gateway import BudgetExceeded, LLMManager
from core.schemas import ExecutionPlan
from core.trace_content import image_info, sanitize_content


def gemini_response(text="answer", finish="STOP", tokens=12):
    return SimpleNamespace(
        text=text,
        candidates=[SimpleNamespace(finish_reason=finish)],
        usage_metadata=SimpleNamespace(model_dump=lambda **kwargs: {"total_token_count": tokens}),
        prompt_feedback=None,
    )


@pytest.fixture
def images():
    return [Image.new("RGBA", (12, 8), (255, 0, 0, 128)), Image.new("L", (5, 3), 80)]


@pytest.mark.parametrize("as_tuple", [False, True])
def test_gemini_multi_image_order_and_request_settings(monkeypatch, images, as_tuple):
    captured = {}

    def generate(**kwargs):
        captured.update(kwargs)
        return gemini_response()

    config = AppConfig()
    roles = dict(config.roles, judge=RoleConfig(max_output_tokens=8192, thinking_level="high"))
    manager = LLMManager(config=config.model_copy(update={"roles": roles}), credentials={})
    monkeypatch.setattr(
        manager,
        "_client",
        lambda *args: SimpleNamespace(models=SimpleNamespace(generate_content=generate)),
    )
    answer, metadata = manager.call_llm(
        "original first, crop second",
        image=tuple(images) if as_tuple else images,
        agent_role="judge",
        system_instruction="verify both",
        json_output=True,
        response_schema=ExecutionPlan,
    )

    first, second, prompt = captured["contents"]
    assert prompt == "original first, crop second"
    assert [(item.size, item.mode) for item in (first, second)] == [
        ((12, 8), "RGB"),
        ((5, 3), "RGB"),
    ]
    assert first.getpixel((0, 0)) == (255, 0, 0)
    assert second.getpixel((0, 0)) == (80, 80, 80)
    assert [item.mode for item in images] == ["RGBA", "L"]
    request = captured["config"]
    assert request.system_instruction == "verify both"
    assert request.response_mime_type == "application/json"
    assert request.response_json_schema["type"] == "object"
    assert request.max_output_tokens == 8192
    assert request.thinking_config.thinking_level.value.lower() == "high"
    assert 0 < request.http_options.timeout <= 30000
    assert answer == "answer" and metadata["usage"] == {"total_token_count": 12}
    assert len(manager.calls) == 1


@pytest.mark.parametrize("provider", ["openai", "gpu"])
def test_openai_compatible_multi_image_serialization(provider, images):
    captured = {}

    def create(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(
            choices=[
                SimpleNamespace(message=SimpleNamespace(content="answer"), finish_reason="stop")
            ],
            usage=SimpleNamespace(model_dump=lambda **kwargs: {"total_tokens": 18}),
        )

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    manager = LLMManager(config=AppConfig(), credentials={})
    answer, usage, finish = manager._provider_call(
        provider, client, "test-model", "question", "verify", images, 0.1, True, None
    )

    assert captured["messages"][0] == {"role": "system", "content": "verify"}
    content = captured["messages"][1]["content"]
    assert content[0] == {"type": "text", "text": "question"}
    assert len(content) == 3
    decoded = []
    for part in content[1:]:
        assert part["type"] == "image_url"
        prefix, payload = part["image_url"]["url"].split(",", 1)
        assert prefix == "data:image/png;base64"
        with Image.open(BytesIO(base64.b64decode(payload))) as image:
            decoded.append((image.size, image.mode, image.getpixel((0, 0))))
    assert decoded == [((12, 8), "RGB", (255, 0, 0)), ((5, 3), "RGB", (80, 80, 80))]
    assert captured["response_format"] == {"type": "json_object"}
    assert captured["max_tokens"] == 2048
    assert 0 < captured["timeout"] <= 30
    assert (answer, usage, finish) == ("answer", {"total_tokens": 18}, "stop")


@pytest.mark.parametrize("provider", ["gemini", "openai"])
def test_legacy_single_image_keeps_transport_shape(provider, images):
    captured = {}

    def create(**kwargs):
        captured.update(kwargs)
        return (
            gemini_response()
            if provider == "gemini"
            else SimpleNamespace(
                choices=[
                    SimpleNamespace(message=SimpleNamespace(content="answer"), finish_reason="stop")
                ],
                usage=None,
            )
        )

    client = SimpleNamespace(
        models=SimpleNamespace(generate_content=create),
        chat=SimpleNamespace(completions=SimpleNamespace(create=create)),
    )
    manager = LLMManager(config=AppConfig(), credentials={})
    manager._provider_call(provider, client, "test", "question", None, images[0], 0.1, False, None)
    if provider == "gemini":
        assert len(captured["contents"]) == 2
        assert captured["contents"][0].size == images[0].size
        assert captured["contents"][1] == "question"
    else:
        assert len(captured["messages"][0]["content"]) == 2


def test_multi_image_metadata_preserves_order_without_binary_content(images):
    single = {"width": 12, "height": 8, "media_type": "image/png"}
    expected = {
        "image_count": 2,
        "images": [single, {"width": 5, "height": 3, "media_type": "image/png"}],
    }
    assert image_info(images[0]) == single
    assert image_info(images) == expected
    assert image_info(tuple(images)) == expected
    sanitized = sanitize_content({"image_info": image_info(images), "image": images})
    assert sanitized == {"image_info": expected, "image": expected["images"]}
    assert "base64" not in json.dumps(sanitized)
    assert "PIL" not in json.dumps(sanitized)
    box = {"xmin": 0.1, "ymin": 0.2, "xmax": 0.8, "ymax": 0.9}
    assert sanitize_content({"box": box}) == {"box": box}
    crop_metadata = {
        "images_supplied": 2,
        "verification_crops": [{"image_index": 1, "source_region_id": "region-1", "box": box}],
        "crop_checks": [{"image_index": 1, "target_match": True}],
        "zoom": {"min_short_side": 640, "max_upscale": 2},
        "crop_errors": [{"code": "crop_unavailable"}],
    }
    assert sanitize_content(crop_metadata) == crop_metadata


def test_gemini_multi_image_stream_preserves_order_config_and_usage(monkeypatch, images):
    captured = {}

    def stream(**kwargs):
        captured.update(kwargs)
        yield SimpleNamespace(text="first ", usage_metadata=None, candidates=[])
        yield gemini_response("second", tokens=29)

    config = AppConfig()
    roles = dict(config.roles, judge=RoleConfig(max_output_tokens=8192, thinking_level="high"))
    manager = LLMManager(config=config.model_copy(update={"roles": roles}), credentials={})
    monkeypatch.setattr(
        manager,
        "_client",
        lambda *args: SimpleNamespace(models=SimpleNamespace(generate_content_stream=stream)),
    )
    assert list(manager.stream_llm("verify", image=images, agent_role="judge")) == [
        "first ",
        "second",
    ]
    assert [image.size for image in captured["contents"][:-1]] == [(12, 8), (5, 3)]
    assert captured["contents"][-1] == "verify"
    assert captured["config"].max_output_tokens == 8192
    assert captured["config"].thinking_config.thinking_level.value.lower() == "high"
    assert manager.calls[0]["usage"] == {"total_token_count": 29}
    assert manager.calls[0]["status"] == "success"
    assert len(manager.calls) == 1


def test_multi_image_truncation_retry_keeps_images_and_counts_attempts(monkeypatch, images):
    captured = []

    def generate(**kwargs):
        captured.append(kwargs)
        return gemini_response("partial", "MAX_TOKENS") if len(captured) == 1 else gemini_response()

    manager = LLMManager(config=AppConfig(), credentials={})
    monkeypatch.setattr(
        manager,
        "_client",
        lambda *args: SimpleNamespace(models=SimpleNamespace(generate_content=generate)),
    )
    answer, metadata = manager.call_llm("verify", image=images, agent_role="judge")
    assert answer == "answer"
    assert [entry["config"].max_output_tokens for entry in captured] == [2048, 4096]
    assert [[image.size for image in entry["contents"][:-1]] for entry in captured] == [
        [(12, 8), (5, 3)],
        [(12, 8), (5, 3)],
    ]
    assert [attempt["status"] for attempt in metadata["attempts"]] == ["error", "success"]
    assert len(manager.calls) == 2


def test_multi_image_request_does_not_bypass_call_budget(monkeypatch, images):
    manager = LLMManager(config=AppConfig(budget=BudgetConfig(max_llm_calls=1)), credentials={})
    client = SimpleNamespace(
        models=SimpleNamespace(generate_content=lambda **kwargs: gemini_response())
    )
    monkeypatch.setattr(manager, "_client", lambda *args: client)
    manager.call_llm("first", image=images)
    with pytest.raises(BudgetExceeded):
        manager.call_llm("second", image=images)
    assert len(manager.calls) == 1


@pytest.mark.parametrize("image", [[Image.new("RGB", (1, 1)), b"not an image"], "invalid"])
def test_invalid_images_fail_before_budget_admission(image):
    manager = LLMManager(config=AppConfig(), credentials={})
    with pytest.raises(TypeError, match="PIL"):
        manager.call_llm("verify", image=image)
    with pytest.raises(TypeError, match="PIL"):
        list(manager.stream_llm("verify", image=image))
    assert manager._attempt_count == 0
    assert not manager.calls


def test_empty_image_sequence_is_text_only_for_non_visual_provider(monkeypatch):
    config = AppConfig()
    providers = dict(
        config.providers,
        openai=ProviderConfig(model="test", api_key_env="OPENAI_API_KEY", supports_images=False),
    )
    manager = LLMManager(config=config.model_copy(update={"providers": providers}), credentials={})
    captured = {}

    def create(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(
            choices=[
                SimpleNamespace(message=SimpleNamespace(content="answer"), finish_reason="stop")
            ],
            usage=None,
        )

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(manager, "_client", lambda *args: client)
    assert manager.call_llm("question", image=[], preferred_provider="openai")[0] == "answer"
    assert captured["messages"] == [{"role": "user", "content": "question"}]
