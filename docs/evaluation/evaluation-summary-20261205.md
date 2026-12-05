# Tóm tắt Đánh giá Hệ thống Multi-Agent VQA: VietTravel & OWLViz

- **Ngày**: 2026-12-05 | **Backend**: Vertex AI (`project=thainguyen-503609`, `location=global`)
- **Judge Semantic Match**: `gemini-2.5-flash-lite` (`temperature=0`, `thinking_budget=0`, batch 20/call)
- **Nhánh Git**: `eval/hanoi-small-batch` (đã push `origin` @ `46a32b9`) → nhánh mới `eval/owlviz-transfer-analysis`

---

## 1. VietTravel Test (`1,893 / 1,893` case)

### 1.1 Tổng hợp 3 hệ thống (bao gồm First-Pass & After Technical Retry)
*(Đánh giá lại riêng 25 fail case kỹ thuật của `Multi-Agent v3` — giữ nguyên shard gốc, lưu audit tại `technical-retries-20261205/`: phục hồi **25/25 (0 lỗi)**, đạt **EM 6/25 (24.0%)**, **F1 53.70%**, **Semantic 19/25 (76.0%)** — trong đó `original` đúng 11/12, `graph_generated` đúng 8/13.)*

| Hệ thống | Model | Tech Fail | Exact Match | Token F1 | **LLM Semantic Match** | Token / Case | Mean / Median |
|---|---|---:|---:|---:|---:|---:|---:|
| **Multi-Agent v3 *(After Retry)*** | `gemini-3.5-flash` | **0** | 24.04% | **50.12%** | **79.56%** (`1506/1893`) | ~22,290 | ~76s / 49s |
| Multi-Agent v3 *(First-Pass)* | `gemini-3.5-flash` | 25 | 23.72% | 49.41% | 78.55% (`1487/1893`) | 21,900 | 76.7s / 49.3s |
| **Single Flash** | `gemini-3.5-flash` | 3 | **25.46%** | 48.50% | 78.29% (`1482/1893`) | 1,600 | 6.2s / 4.7s |
| **Single Flash-Lite** | `gemini-3.5-flash-lite` | 0 | 21.87% | 42.87% | 72.05% (`1364/1893`) | 1,224 | 2.2s / 2.0s |

### 1.2 Theo nguồn câu hỏi & độ dài đáp án (LLM Semantic Match)

| Nhóm (n) | MA-v3 *(After Retry)* | MA-v3 *(First-Pass)* | Single Flash | Single Flash-Lite |
|---|---:|---:|---:|---:|
| `original` (1,285) | **83.81%** | 82.96% | 82.41% | 76.96% |
| `kg_generated` (430) | **78.37%** | **78.37%** | 74.88% | 71.40% |
| `graph_generated` (178) | 51.69% | 47.19% | **56.74%** | 38.20% |
| Độ dài `1–5 từ` (1,119) | **80.34%** | 79.27% | 80.25% | 75.42% |
| Độ dài `6–20 từ` (449) | **72.38%** | 71.49% | 70.60% | 65.03% |
| Độ dài `21+ từ` (325) | **86.77%** | 85.85% | 82.15% | 70.15% |

- **Đối cặp (MA-v3 After Retry vs Single Flash)**: Cùng đúng `1,370` | Chỉ MA đúng **`136`** | Chỉ Flash đúng `112` (**MA thắng ròng +24 case**) | Cùng sai `275`.
- **Nhận xét chính**:
  - String-match (`EM`) đánh giá thấp chất lượng thật ở câu trả lời ngắn so với tham chiếu dài (`21+ từ`: EM `0%`, nhưng Semantic đạt **86.77%**).
  - Multi-Agent thắng toàn diện trên `original`, `kg_generated` và đặc biệt vượt trội ở câu hỏi phức tạp dài (`+4.62%` Semantic, `+7.94%` F1 so với Single Flash).
  - Điểm yếu còn lại: `graph_generated` (multi-hop *"gần ... nhất"*) do thiếu nguồn retrieval quan hệ khoảng cách và rule `nearest_scope_required`; chi phí token gấp ~14x Single Flash (riêng `visual` + `judge` chiếm ~69%).

---

## 2. Đánh giá trên bộ OWLViz

### 2.1 Hai Single Model trên toàn bộ bộ OWLViz (`248 / 248` mẫu `data_to_submit.csv` & `251 / 251` đầy đủ)
*(Đã tải & xác minh đủ 12/12 ảnh `lotforsale*` còn thiếu từ URL gốc trong `data_to_submit.csv`, nâng độ phủ từ 194 → **251/251** và **248/248** 1-đối-1 cho `data_to_submit.csv`; 3 mẫu chênh lệch `owlviz_109/125/127` là câu so sánh 2 ảnh iStock. Dùng prompt chính thức `PROMPT_WITHOUT_REASONING`, scorer `match_answer_with_gt`, 0 lỗi kỹ thuật.)*

| Model | Phạm vi | Official EM | Relaxed Opt EM | Token F1 | **Semantic / Extracted** | Mean (s) | Tổng Token (Think) |
|---|---|---:|---:|---:|---:|---:|---:|
| **`gemini-3.5-flash`** | **`data_to_submit.csv` (248)** | **31.45%** (`78/248`) | **31.85%** | **36.74%** | **40.32%** (`100/248`) | 10.66s | 629,243 (310k) |
| **`gemini-3.5-flash-lite`** | **`data_to_submit.csv` (248)** | 20.56% (`51/248`) | 21.37% | 25.86% | 34.68% (`86/248`) | 1.74s | 327,314 (0) |
| `gemini-3.5-flash` | Full manifest (251) | 31.08% (`78/251`) | 31.47% | 36.46% | 39.84% (`100/251`) | 10.60s | 635,423 (313k) |
| `gemini-3.5-flash-lite` | Full manifest (251) | 20.72% (`52/251`) | 21.51% | 26.11% | 34.66% (`87/251`) | 1.74s | 331,202 (0) |

- **Phân tách 194 mẫu thị giác gốc vs 57 mẫu bất động sản (`lotforsale`) mới tải**:
  - **194 mẫu thị giác gốc**: `flash` đạt EM **35.57%** / Semantic **45.36%** vs `flash-lite` EM 24.74% / Semantic 40.72%.
  - **57 mẫu `lotforsale` mới**: `flash` chỉ đạt EM **15.79%** (`9/57`) / Semantic **21.05%** (`12/57`); `flash-lite` đạt EM **7.02%** (`4/57`) / Semantic **14.04%** (`8/57`) — vì nhóm này hỏi *giá niêm yết, thuế nhà đất 2024/2025, mã zoning, quy định HOA* buộc phải **đọc địa chỉ/thửa đất từ ảnh rồi tra cứu web ngoài ảnh** (cả 2 single model không có web search đều bó tay hoặc suy đoán).

### 2.2 Transfer Multi-Agent trên 10 mẫu OWLViz phân tầng (2 mẫu/loại × 5 loại)

| Hệ thống | Official EM | Opt / Semantic Match | Tech Fail | Token / Mẫu |
|---|---:|---:|---:|---:|
| **Multi-Agent (`doan_demo`, chưa adapt)** | **6/10 (60%)** | **7/10 (70%)** | 1 | 24,249 |
| **Single Flash** | 5/10 (50%) | 6/10 (60%) | 0 | 2,747 |
| **Single Flash-Lite** | 2/10 (20%) | 5/10 (50%) | 0 | 1,341 |

- **Thắng nhờ khoanh vùng (`regions`)**: đúng `white` ở `owlviz_005` (màu mui xe buýt — cả 2 single model bị thân xe đánh lừa trả `red`), đúng `no` ở `owlviz_021` (`flash` sai `yes`), đúng `19` ở `owlviz_003` (`regions=19`), chuẩn format `a` ở `owlviz_000`.
- **4 ca lỗi tiêu biểu từ trace**:
  1. `owlviz_002` (`12` → `5`): khoanh được vùng áp phích nhưng **không zoom-crop** để đọc lại số nhỏ.
  2. `owlviz_055` (`""`, `MAX_TOKENS`): đốt 12.5k thinking tokens + JSON đếm dài làm tràn output limit.
  3. `owlviz_012` (`a` → `a. More than 8`): suy luận đúng (`regions=13 > 8`) nhưng lọt format MCQ.
  4. `owlviz_062` (`6th, 18th` → `6th, 15th`): chỉ khoanh 2 người đội mũ thay vì đánh dấu toàn hàng rồi đếm bằng code.
  5. Dư thừa miền di sản (`recog=unrecognized` 10/10 mẫu) và dịch 2 chiều Anh → Việt → Anh ở `draft_response`.

### 2.3 Kết quả **Hybrid Multi-Agent v1** trên toàn bộ **`248 / 248`** mẫu OWLViz (`data_to_submit.csv`)
*(Profile [owlviz-multiagent-v1-hybrid.yaml](file:///D:/Projects/doan/doan_demo/config/evaluation/owlviz-multiagent-v1-hybrid.yaml): `coordinator`/`knowledge` dùng `3.5-flash-lite`, `aggregator` dùng `2.5-flash-lite`, `visual`/`judge` giữ `3.5-flash` với Adaptive Zoom-Crop, Grid/Point-Count NMS, Python Arithmetic, Vertex Google Search Grounding và Dual-Image Judge.)*

| Hệ thống (n=248) | Official EM | Relaxed Opt EM | Token F1 | **LLM Semantic Match** | Mean (s) | Token/mẫu |
|---|---:|---:|---:|---:|---:|---:|
| **🏆 Hybrid Multi-Agent v1** *(2 tech fail)* | **43.15%** (`107/248`) | **43.15%** | **49.63%** | **48.39%** (`120/248`) | 31.33s | 12,769 |
| **Single Flash** (`3.5-flash`) | 31.45% (`78/248`) | 31.85% | 36.74% | 40.32% (`100/248`) | 10.66s | 2,537 |
| **Single Flash-Lite** (`3.5-flash-lite`) | 20.56% (`51/248`) | 21.37% | 25.86% | 34.68% (`86/248`) | 1.74s | 1,320 |

- **Phân tách 191 mẫu thị giác vs 57 mẫu bất động sản (`lotforsale`)**:
  - **191 mẫu thị giác**: Hybrid đạt **EM `51.31%` (`98/191`, `+15.18%` so với Single Flash `36.13%`)** | **F1 `57.52%`** | **Semantic `56.02%` (`+9.95%` so với Single Flash `46.07%`)**.
  - **57 mẫu `lotforsale`**: Hybrid đạt EM `15.79%`, F1 **`23.20%`** (vs `19.75%`), Semantic **`22.81%`** (vs `21.05%`) — giới hạn chủ yếu do các tin rao BĐS 2024/2025 thay đổi giá/thuế theo thời điểm tra cứu web.
- **Vượt Single Flash trên mọi nhóm chiến lược**: `zoom_read` (`+18.8%` EM / `+10.1%` Sem), `dense_count` (`+12.7%` EM / `+7.3%` Sem), `attribute_verify` (`+19.4%` EM / `+6.5%` Sem), `ocr_then_web_lookup` (`+2.4%` EM / `+7.1%` Sem), `ordinal_grid` (`+50.0%` EM).
- **So sánh đối cặp (Hybrid vs Single Flash, n=248)**:
  - **Official EM**: Cùng đúng `72` | Chỉ Hybrid đúng **`35`** | Chỉ Single Flash đúng **`6`** (**Hybrid thắng ròng `+29` câu**).
  - **Semantic Match**: Cùng đúng `88` | Chỉ Hybrid đúng **`32`** | Chỉ Single Flash đúng **`12`** (**Hybrid thắng ròng `+20` câu**).

---

## 3. Hướng cải tiến & Fine-tune (giữ nguyên luồng kiến trúc gốc)

Giữ nguyên đồ thị LangGraph **`Coordinator → Visual/Tool Experts → Aggregator → Judge (+ Finalizer)`**:

1. **`Coordinator` nhận diện miền & chiến lược (`domain_profile`)**: tách `heritage_vi` vs `visual_inspection` (OWLViz: tắt entity di sản/Wikipedia, giữ tiếng Anh, định tuyến 6 chiến lược `zoom_read` / `point_count` / `ordinal_sequence` / `spatial_relation` / `attribute_verify` / **`ocr_then_web_lookup`** — tự động kích hoạt `knowledge_agent` gắn Google Search cho nhóm 57 câu bất động sản/thuế/zoning cần tra cứu ngoài ảnh).
2. **`Visual Agent` nâng cấp Zoom-Crop + Detect-then-Count bằng Python**:
   - Tự crop vùng nhỏ (< 5% ảnh, +15% padding) ở độ phân giải gốc để đọc chữ/số nhỏ (`owlviz_002`).
   - Với bài toán đếm/thứ tự đông người (`owlviz_055`, `owlviz_062`): xuất tọa độ điểm gọn `[{"x","y","cls"}]` (chia lưới `2×2` nếu dày) rồi để **Python đếm, khử trùng và tính thứ tự**.
3. **`Judge` thành Visual Evidence Verifier**: nhận trực tiếp ảnh crop vùng bằng chứng + kết quả đếm để kiểm chéo thay vì kiểm trích dẫn Wikipedia.
4. **Hợp đồng định dạng & ngân sách `thinking_level`**: hậu xử lý chuẩn format ở `core/benchmark_answers.py` (MCQ → `a/b/c/d`, numeric → số trần); đặt `thinking_level: low` cho `coordinator`/`aggregator`/`finalizer`, `medium` cho `visual`/`judge` (chống `MAX_TOKENS`, giảm ~40% token).
5. **Fine-tune theo vai trò**:
   - `visual_agent` (Gemini SFT trên Vertex hoặc LoRA Qwen2.5-VL): **PixMo-Points / TallyQA / CountBench** (chấm điểm & đếm) + **V\* Bench / TextVQA** (zoom-crop đọc chi tiết nhỏ).
   - `coordinator` (`flash-lite`): phân loại 5 chiến lược thị giác + bbox gợi ý ban đầu (< 1s).
   - `judge`: huấn luyện trên hard negatives `(crop + claim → supported/contradicted)` sinh từ ca sai thực tế của `single-flash`.
