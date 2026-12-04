import json

from core.benchmark_answers import (
    BENCHMARK_ADAPTIVE_ANSWER_INSTRUCTION,
    classify_benchmark_answer,
    structured_answer_context,
)
from core.config import BenchmarkAnswerPolicy, load_config
from tests.conftest import FakeLLM
from tests.test_recognition import NoSources, recognition_response
from workflow.service import RunService


def test_insufficient_information_with_co_is_a_refusal():
    assert classify_benchmark_answer('Không có đủ thông tin để xác định địa điểm.') == 'refusal'
    assert classify_benchmark_answer('Chưa có đủ thông tin để trả lời.') == 'refusal'
    assert classify_benchmark_answer('Không có cây nào ở bên trái.') == 'answer'


def test_adaptive_answer_uses_original_question_and_preserves_grounded_verdicts(photo):
    base = recognition_response(rivals=True)

    def responder(role, kwargs):
        if kwargs.get('system_instruction') == BENCHMARK_ADAPTIVE_ANSWER_INSTRUCTION:
            payload = json.loads(kwargs['prompt'])
            assert payload['question'] == 'Đây là công trình nào?'
            assert isinstance(payload['context_excerpt'], dict)
            assert 'accepted_answers' not in kwargs['prompt']
            assert 'case_id' not in kwargs['prompt']
            assert kwargs['image'] is not None
            return 'Chưa đủ thông tin để xác định.'
        return base(role, kwargs)

    cfg = load_config('config/hanoi-evidence.yaml').model_copy(update={
        'benchmark_answer': BenchmarkAnswerPolicy(enabled=True, mode='forced', output_contract='adaptive_v3'),
    })
    manager = FakeLLM(responder, cfg)
    result = RunService(manager, benchmark=True, search_engine_factory=NoSources).run(photo, 'Đây là công trình nào?')
    assert result.status == 'unverified'
    assert result.answer_status == 'benchmark_refused'
    assert result.recognition.status == 'ambiguous'
    assert result.judge_report['benchmark_answer']['grounded_answer_status'] == 'needs_clarification'
    assert result.plan['answer_contract'] == 'adaptive_v3'


def test_structured_context_stays_valid_and_bounded_without_cutting_json(photo):
    manager = FakeLLM(recognition_response(rivals=True), load_config('config/hanoi-evidence.yaml'))
    result = RunService(manager, benchmark=True, search_engine_factory=NoSources).run(photo, 'Đây là công trình nào?')
    result.evidence.extend({'evidence_id': str(i), 'text': 'oversized text ' * 1000, 'kind': 'source'} for i in range(4))
    context, truncated = structured_answer_context(result, 1000)
    encoded = json.dumps(context, ensure_ascii=False)
    assert len(encoded) <= 1000
    assert json.loads(encoded) == context
    assert truncated
    assert 'slots' in context and 'claims' in context
