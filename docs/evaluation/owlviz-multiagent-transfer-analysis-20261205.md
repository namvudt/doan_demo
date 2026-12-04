# Đánh giá Transfer Multi-Agent trên 10 mẫu OWLViz & Đề xuất Cải tiến Kiến trúc

Nhánh: `eval/owlviz-transfer-analysis` (tách từ `eval/hanoi-small-batch` @ `46a32b9`)  
Ngày: 2026-12-05 | Backend: Vertex AI (`thainguyen-503609`, `location=global`, `gemini-3.5-flash`).

---

## 1. Thiết kế mẫu & Kết quả so sánh trên 10 mẫu OWLViz phân tầng

Chọn xác định (theo thứ tự gốc trong `owlviz_manifest.json`, không nhìn nhãn trước) **10 mẫu phân tầng đều qua cả 5 dạng câu hỏi** (2 mẫu/loại): `mcq`, `yes_no`, `numeric_count`, `short_text`, `list_multi`.

| Hệ thống | Official EM | Relaxed Opt / Semantic Match | Tech Fail | Tổng Token | Token / mẫu |
|---|---:|---:|---:|---:|---:|
| **Multi-Agent (`doan_demo`, chưa adapt)** | **6/10 (60%)** | **7/10 (70%)** | 1 | 242,488 | 24,249 |
| **Single `gemini-3.5-flash`** | 5/10 (50%) | 6/10 (60%) | 0 | 27,470 | 2,747 |
| **Single `gemini-3.5-flash-lite`** | 2/10 (20%) | 5/10 (50%) | 0 | 13,406 | 1,341 |

### Chi tiết từng mẫu

| Case ID | Loại | Reference | Multi-Agent (EM / Opt) | Single Flash (EM / Sem) | Single Flash-Lite (EM / Sem) | Calls / Regions / Tokens (MA) |
|---|---|---|---|---|---|---|
| `owlviz_000` | `mcq` | `a` | **`a`** (✅ / ✅) | verbose (❌ / ✅) | verbose (❌ / ✅) | 5 / 8 / 24,436 |
| `owlviz_001` | `yes_no` | `yes` | **`yes`** (✅ / ✅) | `yes` (✅ / ✅) | `yes` (✅ / ✅) | 5 / 3 / 16,394 |
| `owlviz_002` | `numeric_count` | `12` | `5` (❌ / ❌) | **`12`** (✅ / ✅) | `1` (❌ / ❌) | 5 / 1 / 19,099 |
| `owlviz_003` | `numeric_count` | `19` | **`19`** (✅ / ✅) | **`19`** (✅ / ✅) | `18` (❌ / ❌) | 6 / 19 / 39,043 |
| `owlviz_005` | `short_text` | `white` | **`white`** (✅ / ✅) | `red` (❌ / ❌) | `red` (❌ / ❌) | 5 / 2 / 17,176 |
| `owlviz_008` | `short_text` | `burt's bees` | **`Burt's Bees`** (✅ / ✅) | **`Burt's Bees`** (✅ / ✅) | verbose (❌ / ✅) | 5 / 1 / 17,564 |
| `owlviz_012` | `mcq` | `a` | `a. More than 8` (❌ / ✅) | **`a`** (✅ / ✅) | verbose (❌ / ✅) | 6 / 13 / 38,878 |
| `owlviz_021` | `yes_no` | `no` | **`no`** (✅ / ✅) | `yes` (❌ / ❌) | **`no`** (✅ / ✅) | 5 / 1 / 17,254 |
| `owlviz_055` | `list_multi` | `hijabs: 1, hats: 0, headsets: 7` | `""` *(MAX_TOKENS)* (❌ / ❌) | sai/cắt (❌ / ❌) | `headset: 2` (❌ / ❌) | 3 / 0 / 23,055 |
| `owlviz_062` | `list_multi` | `6th, 18th` | `6th, 15th` (❌ / ❌) | verbose sai (❌ / ❌) | `42nd` (❌ / ❌) | 6 / 2 / 29,589 |

---

## 2. Phân tích nguyên nhân gốc từ trace

### Điểm mạnh có sẵn của kiến trúc gốc trên OWLViz
- Cơ chế **đề xuất vùng quan tâm (`regions`)** trong `visual_agent` giúp Multi-Agent thắng trực diện Single Flash ở các câu hỏi dễ đánh lừa thị giác toàn ảnh:
  - `owlviz_005`: khoanh được 2 vùng mui xe buýt → trả đúng **`white`** trong khi cả `flash` lẫn `flash-lite` bị màu thân xe đánh lừa trả `red`.
  - `owlviz_003` (`regions=19`) và `owlviz_012` (`regions=13`): liệt kê chi tiết từng đối tượng trước khi tổng hợp.
  - `owlviz_021`: khoanh đúng người ở hàng 33 → trả đúng **`no`** (Single Flash sai `yes`).

### 5 điểm nghẽn bộc lộ trực tiếp trong trace
1. **Khoanh vùng nhưng chưa zoom-crop để đọc chi tiết nhỏ (`owlviz_002`)**: `visual_agent` khoanh vùng áp phích `[0.73, 0.28, 0.83, 0.49]` (chỉ ~10% chiều rộng ảnh) nhưng `ocr_text=""` và không cắt phóng to (zoom-crop) ảnh gốc để kiểm tra lại → đọc nhầm số `12` thành `5`.
2. **Tràn `MAX_TOKENS` do `thinking` không giới hạn + JSON vùng dài (`owlviz_055`)**: `visual_agent` đốt **12,495 thinking tokens** trong 1 lượt đếm đám đông, bị cắt giữa chừng (`TruncatedModelResponse`), trả chuỗi rỗng.
3. **Lọt định dạng MCQ ở bước chốt (`owlviz_012`)**: suy luận đúng hoàn toàn (`regions=13 > 8` → `a`), nhưng finalizer xuất `"a. More than 8"` thay vì `"a"` nên mất điểm Official EM.
4. **Đếm thứ tự/số lượng hoàn toàn bằng văn bản (`owlviz_062`)**: chỉ khoanh 2 người đội mũ thay vì đánh dấu toàn bộ hàng người rồi sắp thứ tự bằng code → đếm lệch vị trí thứ `18th` thành `15th`.
5. **Lệch miền & ngôn ngữ + dư thừa chi phí**: toàn bộ 10/10 case đều chạy qua kiểm tra nhận diện di sản (`recog=unrecognized`) và viết `draft_response` bằng **tiếng Việt** cho câu hỏi **tiếng Anh** (dịch 2 chiều gây mất sắc thái), tốn trung bình **24.2k token/mẫu** (~9x Single Flash).

---

## 3. Đề xuất cải tiến & fine-tune (giữ nguyên luồng kiến trúc gốc)

Giữ nguyên khung 4 tầng **`Coordinator → Visual/Tool Experts → Aggregator → Judge (+ Finalizer)`** trong LangGraph, chỉ mở rộng profile/tool và tinh chỉnh từng vai trò:

### A. Giữ nguyên luồng — Mở rộng Domain Profile & Visual Tools (không phá kiến trúc)
1. **Thêm `domain_profile` tại `Coordinator` (`heritage_vi` | `visual_inspection`)**:
   - Với `visual_inspection` (OWLViz): tắt nhận diện thực thể di sản & `knowledge_agent` (Wikipedia), giữ nguyên ngôn ngữ câu hỏi (Anh → Anh), đồng thời phân loại bài toán thị giác thành 5 chiến lược cụ thể: `zoom_read`, `point_count`, `ordinal_sequence`, `spatial_relation`, `attribute_verify`.
2. **Nâng cấp `visual_agent` từ "mô tả vùng" sang "Zoom-Crop + Point-Count có công cụ Python"**:
   - **Adaptive Zoom-Crop**: khi `Coordinator`/`Visual` trả bounding box có diện tích nhỏ (< 5% ảnh) hoặc tác vụ `zoom_read` (`owlviz_002`), hệ thống tự crop vùng đó ở độ phân giải gốc (có padding 15–20%) và gọi lượt kiểm tra thứ 2 **trên ảnh đã crop** (không phụ thuộc OCR Hán-Nôm).
   - **Detect-then-Count / Tile-and-Merge cho bài toán đếm & thứ tự (`owlviz_055`, `owlviz_062`)**: yêu cầu `visual_agent` xuất danh sách tọa độ điểm gọn `[{"x": ..., "y": ..., "cls": ...}]` (không viết mô tả dài), có thể chia lưới `2×2` cho ảnh đông người; **code Python thực hiện đếm, lọc trùng (NMS/khoảng cách) và sắp xếp thứ tự hàng**.
3. **Chuyển vai trò `Judge` từ "kiểm trích dẫn Wikipedia" sang "Visual Evidence & Consistency Verifier"**:
   - `Judge` nhận **ảnh crop của vùng bằng chứng** + kết quả đếm/trả lời nháp để kiểm chéo (ví dụ: xác nhận số trên ảnh crop có đúng là `12` không, hoặc màu mui xe có đúng là `white` không).
4. **Hợp đồng định dạng đầu ra (`core/benchmark_answers.py`) + giới hạn `thinking_level`**:
   - Chuẩn hóa cứng đầu ra theo format câu hỏi (MCQ → chỉ ký tự `a/b/c/d`; numeric → chỉ con số; list → đúng khuôn mẫu `[k]: [v]`).
   - Đặt `thinking_level: low` cho `coordinator`/`aggregator`/`finalizer`, `medium` cho `visual`/`judge` để tránh `MAX_TOKENS` như `owlviz_055` và giảm 35–45% token/độ trễ.

### B. Hướng Fine-tune theo từng vai trò (giữ nguyên đồ thị LangGraph)
1. **Fine-tune `visual_agent` (Vertex AI Gemini Supervised Fine-Tuning hoặc LoRA trên Qwen2.5-VL-7B/32B)**:
   - Dữ liệu: kết hợp **PixMo-Points / TallyQA / CountBench** (đếm & chấm tọa độ chính xác), **V\* Bench / TextVQA / DocVQA** (zoom-crop đọc chữ/số siêu nhỏ), và dữ liệu **annotated crop** (câu hỏi + ảnh crop → câu trả lời ngắn chính xác).
   - Mục tiêu: tăng độ chính xác tọa độ/đếm ở ảnh dày đặc (`owlviz_055`, `owlviz_062`) và giảm hoàn toàn lỗi tràn token.
2. **Fine-tune `coordinator` (trên model nhỏ `flash-lite`)**:
   - Dữ liệu: 2k–5k mẫu phân loại ý định thị giác (kèm bounding-box gợi ý ban đầu & chiến lược `zoom_read` / `point_count` / `ordinal_sequence` / `yes_no` / `mcq`).
   - Mục tiêu: định tuyến chính xác trong < 1s, chi phí cực thấp.
3. **Fine-tune `judge` (Visual Verifier)**:
   - Dữ liệu cặp `(ảnh crop + câu hỏi + đáp án nháp → verdict: supported / contradicted + correction)` sinh từ các lỗi sai thực tế của `single-flash` trên tập train/val (hard negatives như `red` vs `white`, `5` vs `12`, đếm thiếu/thừa).
   - Mục tiêu: biến `Judge` thành bộ lọc sửa sai thị giác thật sự thay vì chỉ kiểm tra trích dẫn văn bản.
