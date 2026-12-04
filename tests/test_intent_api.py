"""Conditional answers keep their provenance through the API and stage projections."""

from fastapi.testclient import TestClient

from api.main import create_app
from api.worker import Worker
from tests.conftest import FakeLLM
from tests.test_api import enqueue, identity, upload
from tests.test_api import settings as settings
from tests.test_intent_contract import QUERY, premise_responder


def test_conditional_answer_and_premise_are_visible_in_api_result(settings, photo, monkeypatch):
    monkeypatch.setenv("HERITAGE_CONFIG", "config/hanoi-evidence.yaml")
    with TestClient(
        create_app(settings, manager_factory=lambda config: FakeLLM(premise_responder, config))
    ) as client:
        auth = identity(client)
        identifier = enqueue(client, auth, upload(client, auth, photo), question=QUERY)
        assert Worker(client.app.state.runtime).process_one()
        response = client.get(f"/api/v1/runs/{identifier}/result", headers=auth)
        assert response.status_code == 200
        result = response.json()
        assert result["answer_status"] == "answered"
        assert "Theo các dữ kiện trong câu hỏi" in result["final_response"]
        assert any(e["kind"] == "premise" and e["text"] == QUERY for e in result["evidence"])
        assert not result["sources"]
        steps = client.get(f"/api/v1/runs/{identifier}/steps", headers=auth).json()["items"]
        assert steps["judge"]["payload"]["answer_status"] == "answered"
        assert "thuộc tỉnh C" in result["final_response"]
