"""Conservative answer-target checks and explicit, conditional location reasoning."""

import re

from core.evidence import normalized_text


def answer_kind(question):
    text = normalized_text(question)
    administrative_level = (
        r"(?:tinh(?:\s+thanh(?:\s+pho)?)?|thanh pho|quoc gia|nuoc|huyen|quan)"
    )
    if re.search(
        rf"\b(?:thuoc|nam|toa lac|o|tai)(?:\s+(?:o|tai|trong))?\s+{administrative_level}\b"
        rf"|\b{administrative_level}\s+nao\b"
        r"|\b(?:xep hang|hang di tich|khoi dung|trung tu|tai dung|nam xay|ton giao|trieu dai)\b"
        r"|\b(?:which country|which province|what country|when built|heritage status)\b",
        text,
    ):
        return "knowledge"
    if re.search(
        r"\b(?:mau gi|mau sac|bao nhieu|loai cong trinh|loai vat the|hinh dang|how many|what colou?r)\b",
        text,
    ):
        return "visual"
    if re.search(
        r"\b(?:nhan dien|dinh danh|danh tinh|ten (?:di tich|dia danh|cong trinh)|identify|identification)\b"
        r"|\b(?:di tich|dia danh|dia diem|cong trinh|thac nuoc|ngoi chua|toa nha|bao tang)\s+(?:nao|gi)\b"
        r"|\b(?:dia danh|dia diem|cong trinh|thac nuoc|ngoi chua|toa nha|bao tang)\s+(?:nay\s+)?la\s+(?:gi|dau)\b"
        r"|\b(?:dia danh|dia diem|cong trinh|di tich|thac nuoc|ngoi chua|toa nha|bao tang)"
        r"(?:\s+(?:trong|o)\s+(?:buc\s+)?(?:anh|hinh)(?:\s+nay)?)?(?:\s+nay)?\s+la\s+(?:gi|dau)\b"
        r"|\bdi tich\s+lich su\s+nao\b"
        r"|\b(?:which|what)\s+(?:building|monument|place|landmark|site)\b",
        text,
    ):
        return "identity"
    if text in {"day la dau", "day la gi", "what is this place", "what is this monument"}:
        return "identity"
    return None


def recognition_answers_slot(slot):
    """Whole-image identity cannot answer attributes or identify separate regional targets."""
    question = slot.get("question", "")
    return (
        slot.get("evidence_type") == "identity"
        and answer_kind(question) == "identity"
        and not re.search(
            r"\b(?:ben trai|ben phai|phia trai|phia phai|thu nhat|thu hai|left|right)\b",
            normalized_text(question),
        )
    )


def normalize_slot_intents(slots, query):
    result = []
    for slot in slots:
        item = dict(slot)
        kind = answer_kind(item["question"])
        if len(slots) == 1 and answer_kind(query) == "knowledge":
            item["question"], kind = query, "knowledge"
        if kind == "knowledge" and item["evidence_type"] in {"identity", "visual"}:
            item["evidence_type"] = "mixed"
        elif kind == "identity" and item["evidence_type"] == "visual":
            item["evidence_type"] = "identity"
        result.append(item)
    return result


def inference_answers_slot(inference, slot):
    if not inference:
        return False
    question = normalized_text(slot.get("question", ""))
    if question == normalized_text(inference["premise"]):
        return True
    subject = re.escape(normalized_text(inference["subject"]))
    attribute = "tinh" if inference["attribute"] == "province" else "(?:quoc gia|nuoc)"
    return bool(
        re.fullmatch(
            rf"{subject}\s+(?:thuoc|nam o|nam trong|nam tai)\s+{attribute}\s+nao",
            question,
        )
    )


def location_premise_inference(query, catalog_path=None):
    """Only a fully stated two-edge location chain, never facts from model memory.

    Deliberately refuses unsupported forms, instructions, alternative premises,
    negation or extra claims. Its conclusion remains conditional on the query.
    """
    name = r"[\wÀ-ỹ][\wÀ-ỹ .’'–-]{0,79}?"
    match = re.fullmatch(
        rf"\s*(?:Từ việc|Biết rằng)\s+(?P<a>{name})\s+nằm\s+(?:ở|trong|tại)\s+"
        rf"(?P<b>{name})\s+và\s+(?P<b2>{name})\s+(?:nằm\s+(?:ở|trong|tại)|thuộc)\s+"
        rf"(?P<c>{name})\s*,\s*(?:có thể suy ra\s+)?(?P<a2>{name})\s+thuộc\s+"
        r"(?P<kind>tỉnh|quốc gia|nước)\s+nào\s*\?\s*",
        query,
        re.IGNORECASE,
    )
    if not match:
        return None
    values = {key: value.strip() for key, value in match.groupdict().items()}
    if normalized_text(values["a"]) != normalized_text(values["a2"]) or normalized_text(
        values["b"]
    ) != normalized_text(values["b2"]):
        return None
    names = [values[key] for key in ("a", "b", "c")]
    if len({normalized_text(value) for value in names}) != 3 or any(
        not value[0].isupper()
        or re.search(
            r"\b(?:khong|hoac|hay|ignore|system|prompt|tra loi|dap an|bo qua|bat buoc|thuoc|nam o|nam trong)\b",
            normalized_text(value),
        )
        for value in names
    ):
        return None
    kind = "quốc gia" if normalized_text(values["kind"]) in {"quoc gia", "nuoc"} else "tỉnh"
    parent = values["c"]
    if kind == "tỉnh" and re.match(
        r"(?:quoc gia|nuoc|thanh pho|huyen|quan|xa|phuong)\s+", normalized_text(parent)
    ):
        return None
    if kind == "quốc gia" and re.match(
        r"(?:tinh|thanh pho|huyen|quan|xa|phuong)\s+", normalized_text(parent)
    ):
        return None
    if normalized_text(parent).startswith(normalized_text(kind) + " "):
        parent = parent[len(kind) :].strip()
    from core.entities import DEFAULT_CATALOG, EntityCatalog

    catalog = EntityCatalog(catalog_path or DEFAULT_CATALOG)
    known = catalog.entities.get(catalog.resolve(parent), {})
    if kind == "tỉnh" and (
        known.get("entity_type") == "country"
        or re.match(r"(?:quoc gia|nuoc)\s+", normalized_text(parent))
    ):
        return None
    if kind == "quốc gia" and (
        known.get("entity_type") == "administrative_area"
        or re.match(r"(?:tinh|thanh pho|huyen|quan)\s+", normalized_text(parent))
    ):
        return None
    return {
        "subject": values["a"],
        "attribute": "country" if kind == "quốc gia" else "province",
        "parent": parent,
        "premise": query,
        "conclusion": f"Theo các dữ kiện trong câu hỏi, {values['a']} thuộc {kind} {parent}.",
    }
