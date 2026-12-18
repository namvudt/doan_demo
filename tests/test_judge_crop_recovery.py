"""Judge crops remain reproducible through HTTP, worker replay and review-only runs."""

import json
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import func, select

from api.demo import DemoManager
from api.main import create_app
from api.models import ModelAttempt, Run
from api.recovery import checkpoint_nodes
from api.worker import Worker
from core.config import load_config
from core.images import image_bytes
from tests.conftest import FakeLLM
from tests.test_api import enqueue, identity, upload
from tests.test_api import settings as settings
from workflow.service import RunService

BOX = {"xmin": 0.1, "ymin": 0.5, "xmax": 0.4, "ymax": 0.9}
QUERY = "Những chi tiết kiến trúc nào nhìn thấy trong ảnh?"


def crop_response(role, kwargs):
    schema = getattr(kwargs.get("response_schema"), "__name__", "")
    if schema == "ExecutionPlan":
        return json.dumps(
            {
                "selected_agents": ["visual_agent"],
                "requested_slots": [
                    {"slot_id": "detail", "question": QUERY, "evidence_type": "visual"}
                ],
            }
        )
    if schema == "VisualFindings":
        return json.dumps(
            {
                "observations": [{"text": "A red panel is visible.", "box": BOX}],
                "readability": "adequate",
            }
        )
    if schema == "EvidenceReview":
        payload = json.loads(kwargs["prompt"])
        evidence = next(item for item in payload["evidence"] if item["kind"] == "visual")
        return json.dumps(
            {
                "claims": [
                    {
                        "slot_id": "detail",
                        "text": evidence["text"],
                        "kind": "visual",
                        "verdict": "supported",
                        "evidence_ids": [evidence["evidence_id"]],
                    }
                ],
                "crop_checks": [
                    {"region_id": item["region_id"], "target_match": "matched"}
                    for item in payload["verification_crops"]
                ],
            }
        )
    return None


class CropDemoManager(DemoManager):
    def __init__(self, config, judge_images):
        super().__init__(config)
        self.judge_images = judge_images

    def for_run(self, benchmark=False):
        return CropDemoManager(self.config, self.judge_images)

    def call_llm(self, *, agent_role=None, **kwargs):
        original, metadata = super().call_llm(agent_role=agent_role, **kwargs)
        if agent_role == "judge":
            self.judge_images.append([image_bytes(image) for image in kwargs["image"]])
        return crop_response(agent_role, kwargs) or original, metadata


@pytest.fixture
def panel_photo():
    image = Image.new("RGB", (100, 60), "blue")
    image.paste("red", (10, 30, 40, 54))
    return image_bytes(image)


@pytest.fixture
def crop_client(settings, monkeypatch):
    monkeypatch.setenv("HERITAGE_CONFIG", "config/hanoi-evidence-hybrid.yaml")
    images = []
    with TestClient(
        create_app(settings, manager_factory=lambda config: CropDemoManager(config, images))
    ) as client:
        yield client, images


def assert_crop_endpoint_matches_judge(client, images, identifier, auth):
    runtime = client.app.state.runtime
    with runtime.db.session() as session:
        result = session.get(Run, identifier).result
    assert result["status"] == "reviewed"
    crop = result["judge_report"]["verification_crops"][0]
    region = next(item for item in result["regions"] if item["region_id"] == crop["region_id"])
    assert region["zoom"] == {"min_short_side": 640, "max_upscale": 4.0}
    response = client.get(
        f"/api/v1/runs/{identifier}/regions/{crop['region_id']}/image", headers=auth
    )
    assert response.status_code == 200
    assert response.content == images[-1][1]
    return result


def test_api_crop_reproduces_exact_zoom_image_shown_to_judge(crop_client, panel_photo):
    client, images = crop_client
    auth = identity(client)
    identifier = enqueue(client, auth, upload(client, auth, panel_photo), question=QUERY)
    assert Worker(client.app.state.runtime).process_one()
    result = assert_crop_endpoint_matches_judge(client, images, identifier, auth)
    assert len(images) == 1 and len(images[0]) == 2
    assert sum(call["agent_role"] == "visual" for call in result["calls"]) == 1


def test_worker_reconstructs_judge_crop_after_visual_checkpoint(crop_client, panel_photo):
    client, images = crop_client
    auth = identity(client)
    identifier = enqueue(client, auth, upload(client, auth, panel_photo), question=QUERY)
    runtime = client.app.state.runtime
    run, _ = Worker(runtime).claim()
    service = runtime.service(run)
    stream = service.stream(panel_photo, run.question, run.audience, run_id=run.id)
    try:
        for event in stream:
            if event.kind == "node" and event.node == "visual" and event.status == "completed":
                break
    finally:
        stream.close()
        service.llm.close()
    assert "visual" in checkpoint_nodes(runtime.db, identifier)
    assert not images
    with runtime.db.session() as session:
        session.get(Run, identifier).lease_expires_at = time.time() - 1
    assert Worker(runtime).process_one()
    result = assert_crop_endpoint_matches_judge(client, images, identifier, auth)
    assert result["node_metadata"]["visual"]["checkpoint_reused"]
    assert len(images) == 1
    with runtime.db.session() as session:
        assert (
            session.scalar(
                select(func.count())
                .select_from(ModelAttempt)
                .where(ModelAttempt.run_id == identifier, ModelAttempt.agent_role == "visual")
            )
            == 1
        )


def test_review_only_reconstructs_saved_zoom_without_new_crop_tool_call(panel_photo):
    manager = FakeLLM(crop_response, load_config("config/hanoi-evidence-hybrid.yaml"))
    service = RunService(manager)
    parent = service.run(panel_photo, QUERY)
    assert parent.status == "reviewed"
    reviewed = list(service.review_stream(panel_photo, parent))[-1].result
    assert reviewed.status == "reviewed" and len(reviewed.calls) == 1
    assert reviewed.calls[0]["agent_role"] == "judge"
    assert reviewed.judge_report["verification_crops"] == parent.judge_report["verification_crops"]
    assert not reviewed.tool_calls
    assert reviewed.regions == parent.regions
    judge_calls = [call for call in manager.history if call["agent_role"] == "judge"]
    assert len(judge_calls) == 2
    assert image_bytes(judge_calls[0]["image"][1]) == image_bytes(judge_calls[1]["image"][1])
