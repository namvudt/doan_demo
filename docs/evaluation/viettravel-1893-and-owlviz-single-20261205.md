# Báo cáo Đánh giá Đầy đủ: VietTravel (1893/1893) & OWLViz Single-Model (194/194)

Ngày: 2026-12-05  
Transport hoàn tất VietTravel & chấm Semantic/OWLViz: **Vertex AI** (`project=thainguyen-503609`, `location=global`).  
Judge LLM Semantic Match: **`gemini-2.5-flash-lite`** (`temperature=0.0`, `thinking_budget=0`, batch 20/call, bỏ qua không gọi LLM cho các case đã `exact_match=1` hoặc `technical_failure`).

---

## 1. So sánh tổng thể trên VietTravel Test (`1,893 / 1,893` case)

| Hệ thống | Model | Cases | Tech Fail | Exact Match | Token F1 | LLM Semantic Match (All) | Semantic (Answered-only) | Tổng Token | Token/Case | Mean / Median (s) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Multi-Agent v3** | `gemini-3.5-flash` | 1,893 | 25 | 23.72% | **49.41%** | **78.55%** (`1487/1893`) | **79.60%** (`1487/1868`) | 41,456,652 | 21,900 | 76.7s / 49.3s |
| **Single Flash** | `gemini-3.5-flash` | 1,893 | 3 | **25.46%** | 48.50% | 78.29% (`1482/1893`) | 78.41% (`1482/1890`) | 3,028,436 | 1,600 | 6.2s / 4.7s |
| **Single Flash-Lite** | `gemini-3.5-flash-lite` | 1,893 | 0 | 21.87% | 42.87% | 72.05% (`1364/1893`) | 72.05% (`1364/1893`) | 2,316,713 | 1,224 | 2.2s / 2.0s |

### Phân rã theo nguồn câu hỏi (`dataset_source`)

| Nhóm (n) | Multi-Agent v3 (EM / F1 / **Sem**) | Single Flash (EM / F1 / **Sem**) | Single Flash-Lite (EM / F1 / **Sem**) |
|---|---|---|---|
| `original` (1,285) | 17.74% / **46.41%** / **82.96%** *(tf=12)* | **18.83%** / 43.97% / 82.41% *(tf=3)* | 14.32% / 38.32% / 76.96% |
| `kg_generated` (430) | 46.05% / 64.67% / **78.37%** *(tf=0)* | **50.23%** / **66.15%** / 74.88% *(tf=0)* | 48.37% / 62.53% / 71.40% |
| `graph_generated` (178) | 12.92% / 34.20% / 47.19% *(tf=13)* | **13.48%** / **38.50%** / **56.74%** *(tf=0)* | 12.36% / 28.23% / 38.20% |

### Phân rã theo độ dài đáp án tham chiếu (`reference_length`)

| Độ dài tham chiếu (n) | Multi-Agent v3 (EM / F1 / **Sem**) | Single Flash (EM / F1 / **Sem**) | Single Flash-Lite (EM / F1 / **Sem**) |
|---|---|---|---|
| `1–5 từ` (1,119) | 37.98% / 56.81% / 79.27% *(tf=15)* | **41.29%** / **58.37%** / **80.25%** *(tf=1)* | 35.57% / 53.45% / 75.42% |
| `6–20 từ` (449) | **5.35%** / **41.40%** / **71.49%** *(tf=7)* | 4.45% / 39.20% / 70.60% *(tf=2)* | 3.56% / 32.19% / 65.03% |
| `21+ từ` (325) | 0.00% / **35.00%** / **85.85%** *(tf=3)* | 0.00% / 27.32% / 82.15% *(tf=0)* | 0.00% / 21.21% / 70.15% |

### So sánh đối cặp (Multi-Agent v3 vs Single Flash theo Semantic Match, n=1,893)
- Cả hai cùng đúng: **1,352**
- Chỉ Multi-Agent đúng: **135**
- Chỉ Single Flash đúng: **130** *(trong đó 22 case do Multi-Agent gặp technical failure 429; xét các case cùng có câu trả lời, chỉ Single Flash thắng là **108**, tức Multi-Agent thắng ròng **+27 case**)*
- Cả hai cùng sai: **276**

---

## 2. Đánh giá 2 Single Model trên OWLViz (`194 / 194` mẫu có ảnh)

Dùng đúng prompt chính thức `PROMPT_WITHOUT_REASONING` và bộ chấm `scripts/scorer.py` (`match_answer_with_gt`), kèm chẩn đoán Semantic/Extracted Match (`gemini-2.5-flash-lite`) để tách riêng lỗi định dạng (model viết kèm giải thích) với lỗi suy luận thị giác thực sự.

| Model | Cases | Failed | Official EM | Relaxed Option EM | Supplemental F1 | Semantic / Extracted Match | Mean (s) | Tổng Token (Thinking) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **`gemini-3.5-flash`** | 194 | 0 | **35.57%** (`69/194`) | **36.08%** (`70/194`) | **41.38%** | **45.36%** (`88/194`) | 11.23s | 469,998 (221,438) |
| **`gemini-3.5-flash-lite`** | 194 | 0 | 24.74% (`48/194`) | 25.77% (`50/194`) | 30.10% | 40.72% (`79/194`) | 1.72s | 254,107 (0) |

### Phân rã OWLViz theo loại câu hỏi (Official EM & số lỗi viết dài `verbose_fail`)

| Loại câu hỏi (n) | `gemini-3.5-flash` EM (`verbose_fail`) | `gemini-3.5-flash-lite` EM (`verbose_fail`) |
|---|---|---|
| `yes_no` (22) | 59.1% (`1`) | **77.3%** (`0`) |
| `short_text` (74) | **40.5%** (`7`) | 32.4% (`10`) |
| `numeric_count` (61) | **29.5%** (`26`) | 9.8% (`21`) |
| `mcq` (30) | **26.7%** (`7`) | 3.3% (`19`) |
| `list_multi` (7) | 0.0% (`3`) | 0.0% (`0`) |
