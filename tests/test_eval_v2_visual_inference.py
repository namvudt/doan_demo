import pytest

from core.config import AccuracyPolicy
from core.evidence import EvidenceReview, check_claims

QUESTION = "Dựa vào vạch sân, khu vực có thể được dùng cho hoạt động gì?"
CONCLUSION = "Khu vực này có thể được sử dụng cho các hoạt động thể thao hoặc vui chơi."
OBSERVATION = "Sân phẳng có các đường kẻ và vạch sơn phân chia mặt sân."


def checked(*, question=QUESTION, text=CONCLUSION, quote=OBSERVATION, observation=OBSERVATION):
    evidence = [
        {
            "evidence_id": "v",
            "kind": "visual",
            "text": observation,
            "version": "image1",
            "box": [0.1, 0.1, 0.9, 0.9],
        }
    ]
    review = EvidenceReview(
        claims=[
            {
                "slot_id": "s",
                "text": text,
                "kind": "visual_inference",
                "verdict": "supported",
                "evidence_ids": ["v"],
                "quotations": [{"evidence_id": "v", "quote": quote}],
            }
        ],
        slot_assessments=[],
    )
    return check_claims(
        review,
        evidence,
        [{"slot_id": "s", "question": question, "evidence_type": "visual"}],
        AccuracyPolicy(enabled=True),
        identity_resolved=False,
    )[0]


def test_anonymous_marked_court_supports_tentative_broad_use():
    value = checked()
    assert value["verdict"] == "supported" and not value["gate_errors"]


@pytest.mark.parametrize(
    "options",
    [
        {"question": "Sân đã tổ chức sự kiện nào năm 1900?"},
        {"text": "Khu vực này được sử dụng cho các hoạt động thể thao."},
        {"text": "Khu vực này có thể là sân cầu lông."},
        {"text": CONCLUSION + " Nó được xây năm 1900."},
        {"quote": "Dòng chữ không có trong quan sát."},
        {
            "observation": "Sàn trống màu vàng, không thấy đường kẻ.",
            "quote": "Sàn trống màu vàng, không thấy đường kẻ.",
        },
    ],
)
def test_visual_inference_refuses_overclaiming_missing_evidence_and_history(options):
    value = checked(**options)
    assert value["verdict"] != "supported" and value["gate_errors"]
