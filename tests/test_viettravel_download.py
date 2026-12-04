from types import SimpleNamespace

import pytest

from scripts import viettravel


class Response:
    def __init__(self, chunks):
        self.chunks = chunks

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def raise_for_status(self):
        pass

    def iter_content(self, chunk_size):
        yield from self.chunks


def setup(monkeypatch, tmp_path, chunks):
    requests = []
    monkeypatch.setattr(viettravel, "directory", lambda _: tmp_path)

    def get(url, **kwargs):
        requests.append((url, kwargs))
        return Response(chunks)

    monkeypatch.setattr(viettravel.requests, "get", get)
    return requests


def test_bounded_image_download_keeps_revision_tls_and_cache(monkeypatch, tmp_path):
    calls = setup(monkeypatch, tmp_path, [b"abc", b"def"])
    spec = {"dataset": "synthetic/data", "revision": "a" * 40}
    assert viettravel.ensure_image(spec, "VN_999999.jpg", max_bytes=7) == b"abcdef"
    assert "/resolve/" + "a" * 40 + "/images/" in calls[0][0]
    assert calls[0][1].get("verify", True) is True
    assert "Authorization" not in calls[0][1]["headers"]
    assert viettravel.ensure_image(spec, "VN_999999.jpg", max_bytes=7) == b"abcdef"
    assert len(calls) == 1 and not list(tmp_path.rglob("*.download"))


def test_oversize_download_never_populates_dataset_cache(monkeypatch, tmp_path):
    setup(monkeypatch, tmp_path, [b"12345", b"67890"])
    with pytest.raises(ValueError, match="exceeded size"):
        viettravel.ensure_image(
            {"dataset": "synthetic/data", "revision": "a" * 40}, "VN_999999.jpg", max_bytes=9
        )
    assert not (tmp_path / "images/VN_999999.jpg").exists()


def test_requested_model_and_provider_response_version_are_distinct(monkeypatch):
    from core.config import AppConfig
    from core.gateway import LLMManager
    from core.observability import safe_metadata

    config = AppConfig()
    config = config.model_copy(
        update={
            "roles": {
                **config.roles,
                "visual": config.roles["visual"].model_copy(update={"model": "requested-model"}),
            }
        }
    )
    manager = LLMManager(config=config, credentials={})
    reply = SimpleNamespace(
        text="red",
        candidates=[SimpleNamespace(finish_reason="STOP")],
        usage_metadata=None,
        model_version="resolved-version",
    )
    monkeypatch.setattr(
        manager,
        "_client",
        lambda *args: SimpleNamespace(
            models=SimpleNamespace(generate_content=lambda **kwargs: reply)
        ),
    )
    text, metadata = manager.call_llm("color?", agent_role="visual")
    assert text == "red"
    assert metadata["model_used"] == "requested-model"
    assert metadata["response_model_version"] == "resolved-version"
    assert safe_metadata(metadata)["response_model_version"] == "resolved-version"
