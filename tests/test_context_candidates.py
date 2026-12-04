"""A contextual weak guess differs from a competing, supported image identity."""

import json

import pytest

from core.config import load_config
from tests.conftest import FakeLLM
from tests.test_recognition import NAME, NoSources, recognition_response
from workflow.service import RunService


def responder(*, rival_basis="generic_appearance", omit_support=False, initial_rival=False):
    base = recognition_response()

    def reply(role, kwargs):
        text = base(role, kwargs)
        if text is None:
            return None
        result = json.loads(text)
        schema = getattr(kwargs.get("response_schema"), "__name__", "")
        if schema == "ExecutionPlan" and initial_rival:
            result["candidates"] = [{"name": "Công viên thử nghiệm"}]
        if schema == "VisualFindings":
            result["candidates"].append("Công viên thử nghiệm")
            if not omit_support:
                result["candidate_support"].append(
                    {
                        "name": "Công viên thử nghiệm",
                        "basis": rival_basis,
                        "observation_indices": [0, 1]
                        if rival_basis == "distinctive_configuration"
                        else [0],
                    }
                )
        return json.dumps(result)

    return reply


def run(photo, **options):
    config = load_config("config/hanoi-evidence.yaml")
    manager = FakeLLM(responder(**options), config)
    result = RunService(manager, search_engine_factory=NoSources).run(
        photo, "Đây có thể là công trình nào?"
    )
    return result


def test_explicit_generic_context_does_not_force_an_extra_disambiguation(photo):
    result = run(photo)
    assert result.recognition.status == "probable"
    assert result.recognition.name == NAME
    assert result.answer_status == "answered"
    assert sum(c["agent_role"] == "visual" for c in result.calls) == 1
    assert len(result.node_metadata["visual"]["context_candidates"]) == 1
    assert len(result.recognition.candidate_support) == 2


@pytest.mark.parametrize(
    "options",
    [{"rival_basis": "distinctive_configuration"}, {"omit_support": True}],
)
def test_strong_or_undocumented_rival_remains_ambiguous(photo, options):
    result = run(photo, **options)
    assert result.recognition.status == "ambiguous"
    assert result.answer_status == "needs_clarification"


def test_coordinator_disagreement_is_not_overridden_by_visual_strength_alone(photo):
    result = run(photo, initial_rival=True)
    assert result.recognition.status == "ambiguous"
    assert result.answer_status == "needs_clarification"
