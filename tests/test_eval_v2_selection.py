from copy import deepcopy

from scripts.prepare_eval_v2 import FEATURES, question_features, select_validation


def rows():
    questions = [
        "Mái màu gì?",
        "Có bao nhiêu cổng?",
        "Biển tên ghi gì?",
        "Mô tả bố cục",
        "Địa điểm thuộc tỉnh nào?",
        "Tên công trình là gì?",
        "Câu hỏi mẫu A",
        "Câu hỏi mẫu B",
    ]
    return [
        {
            "id": f"{source}-{i}",
            "image": f"{source}-{i}.jpg",
            "split": "validation",
            "dataset_source": source,
            "question": question,
            "answer": "unused",
        }
        for source in ("original", "kg_generated", "graph_generated")
        for i, question in enumerate(questions)
    ]


def test_selection_is_answer_blind_reproducible_balanced_and_covers_features():
    original = rows()
    changed = deepcopy(original)
    for row in changed:
        row["answer"] = "totally different label " * 50
    first = select_validation(original)
    assert [r["id"] for r in first] == [r["id"] for r in select_validation(changed)]
    assert len(first) == len({r["image"] for r in first}) == 24
    assert set().union(*(question_features(r["question"]) for r in first)) == set(FEATURES)
    assert all(
        sum(r["dataset_source"] == s for r in first) == 8
        for s in {r["dataset_source"] for r in first}
    )
