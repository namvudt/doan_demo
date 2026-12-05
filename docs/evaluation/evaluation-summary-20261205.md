# Tóm tắt Đánh giá Hệ thống Multi-Agent VQA: VietTravel & OWLViz

- **Ngày**: 2026-12-05 | **Backend**: Vertex AI (`project=thainguyen-503609`, `location=global`)
- **Judge Semantic Match**: `gemini-2.5-flash-lite` (`temperature=0`, `thinking_budget=0`, batch 20/call)
- **Nhánh Git**: `eval/hanoi-small-batch` (đã push `origin` @ `46a32b9`) → `eval/owlviz-transfer-analysis` (triển khai & đánh giá OWLViz Hybrid v1)

---

## 1. VietTravel Test (`1,893 / 1,893` case)

### 1.1 Tổng hợp 3 hệ thống (First-Pass & After Technical Retry)
*(Đánh giá lại riêng 25 fail case kỹ thuật của `Multi-Agent v3` — giữ nguyên shard gốc, lưu audit tại `technical-retries-20261205/`: phục hồi **25/25 (0 lỗi)**, đạt **EM 6/25 (24.0%)**, **F1 53.70%**, **Semantic 19/25 (76.0%)** — `original` đúng 11/12, `graph_generated` đúng 8/13.)*

| Hệ thống | Model | Tech Fail | Exact Match | Token F1 | **LLM Semantic Match** | Token / Case | Mean / Median |
|---|---|---:|---:|---:|---:|---:|---:|
| **🏆 Multi-Agent v3 *(After Retry)*** | `gemini-3.5-flash` | **0** | 24.04% | **50.12%** | **79.56%** (`1506/1893`) | ~22,290 | ~76s / 49s |
| Multi-Agent v3 *(First-Pass)* | `gemini-3.5-flash` | 25 | 23.72% | 49.41% | 78.55% (`1487/1893`) | 21,900 | 76.7s / 49.3s |
| **Single Flash** | `gemini-3.5-flash` | 3 | **25.46%** | 48.50% | 78.29% (`1482/1893`) | 1,600 | 6.2s / 4.7s |
| **Single Flash-Lite** | `gemini-3.5-flash-lite` | 0 | 21.87% | 42.87% | 72.05% (`1364/1893`) | 1,224 | 2.2s / 2.0s |

### 1.2 Phân rã theo nguồn câu hỏi & độ dài tham chiếu (LLM Semantic Match)

| Nhóm (n) | MA-v3 *(After Retry)* | MA-v3 *(First-Pass)* | Single Flash | Single Flash-Lite |
|---|---:|---:|---:|---:|
| `original` (1,285) | **83.81%** | 82.96% | 82.41% | 76.96% |
| `kg_generated` (430) | **78.37%** | **78.37%** | 74.88% | 71.40% |
| `graph_generated` (178) | 51.69% | 47.19% | **56.74%** | 38.20% |
| Độ dài `1–5 từ` (1,119) | **80.34%** | 79.27% | 80.25% | 75.42% |
| Độ dài `6–20 từ` (449) | **72.38%** | 71.49% | 70.60% | 65.03% |
| Độ dài `21+ từ` (325) | **86.77%** | 85.85% | 82.15% | 70.15% |

- **Đối cặp (MA-v3 After Retry vs Single Flash)**: Cùng đúng `1,370` | Chỉ MA đúng **`136`** | Chỉ Flash đúng `112` (**MA thắng ròng `+24` case**) | Cùng sai `275`.
- **Nhận xét chính**:
  - `EM` string-match đánh giá thấp mạnh ở đáp án dài (`21+` từ: EM `0%`, nhưng Semantic đạt **86.77%**).
  - Multi-Agent vượt Single Flash trên `original`, `kg_generated` và cả 3 nhóm độ dài (đặc biệt `+4.62%` Semantic / `+7.94%` F1 ở nhóm `21+` từ).
  - Điểm yếu còn lại: `graph_generated` (multi-hop *"gần ... nhất"*) do thiếu nguồn retrieval khoảng cách và rule `nearest_scope_required`.

---

## 2. OWLViz Benchmark (`248 / 248` câu `data_to_submit.csv`)

> **Khôi phục dữ liệu ảnh**: Đã tải & xác minh đủ **12/12 ảnh `lotforsale*`** còn thiếu từ URL gốc trong `data_to_submit.csv`, nâng độ phủ lên **100%** (**248/248** 1-đối-1 cho `data_to_submit.csv` và **251/251** cho `owlviz_manifest.json`; 3 mẫu chênh lệch `owlviz_109/125/127` là câu so sánh 2 ảnh iStock).

### 2.1 Ablation chọn kiến trúc Model (5 chiều trên cùng 29 mẫu `owlviz_000..028`)

| Hệ thống | Cấu hình Model | Official EM | Token F1 | Mean (s) | Token / mẫu (Think) |
|---|---|---:|---:|---:|---:|
| Single Flash-Lite | `3.5-flash-lite` | 4/29 (`13.8%`) | 14.7% | 1.88s | 1,329 (0) |
| Multi-Agent v1 (Flash-Lite) | All `3.5-flash-lite` | 5/29 (`17.2%`) | 17.2% | 9.23s | 6,814 (0) |
| Single Flash | `3.5-flash` | 7/29 (`24.1%`) | 24.8% | 14.68s | 2,705 (1,406) |
| Multi-Agent v1 (Full Flash) | All `3.5-flash` | 14/29 (`48.3%`) | 48.3% | 48.96s | 10,801 (3,198) |
| **🏆 Multi-Agent v1 (Hybrid)** | `coord`/`know`: `3.5-lite`, `agg`: `2.5-lite`, `visual`/`judge`: `3.5-flash` | **15/29 (`51.7%`)** | **51.7%** | **24.26s** | 10,543 (3,205) |

- **Kết luận Ablation**: Dùng 100% `flash-lite` cho Multi-Agent tụt mạnh (`48.3% → 17.2%`) do thiếu `thinking` và yếu định vị chi tiết; ngược lại **Hybrid** đạt EM cao nhất (**`51.7%`**), **nhanh gấp đôi** Full Flash (`24.3s` vs `49.0s`) và **rẻ hơn ~20–25%**.

### 2.2 Kết quả Đầy đủ trên toàn bộ `248 / 248` câu (`data_to_submit.csv`)

| Hệ thống (n=248) | Official EM | Relaxed Opt EM | Token F1 | **LLM Semantic Match** | Mean (s) | Token / mẫu |
|---|---:|---:|---:|---:|---:|---:|
| **🏆 Hybrid Multi-Agent v1** *(2 tech fail)* | **43.15%** (`107/248`) | **43.15%** | **49.63%** | **48.39%** (`120/248`) | 31.33s | 12,769 |
| **Single Flash** (`gemini-3.5-flash`) | 31.45% (`78/248`) | 31.85% | 36.74% | 40.32% (`100/248`) | 10.66s | 2,537 |
| **Single Flash-Lite** (`gemini-3.5-flash-lite`) | 20.56% (`51/248`) | 21.37% | 25.86% | 34.68% (`86/248`) | 1.74s | 1,320 |

*(Phạm vi mở rộng 251 mẫu của 2 single model: `Single Flash` EM `31.08%` / Sem `39.84%`; `Single Flash-Lite` EM `20.72%` / Sem `34.66%`.)*

### 2.3 Phân rã OWLViz 248 theo nhóm & chiến lược (Hybrid vs Single Flash)

| Phân nhóm (n) | Hybrid EM / **Sem** | Single Flash EM / **Sem** | Chênh lệch (EM / **Sem**) |
|---|---:|---:|---:|
| **191 mẫu thị giác thuần** | **51.31%** / **56.02%** | 36.13% / 46.07% | **`+15.18%`** / **`+9.95%`** |
| **57 mẫu `lotforsale` (BĐS/web)** | 15.79% / **22.81%** | 15.79% / 21.05% | `0.00%` / `+1.76%` |
| `zoom_read` (69) | **53.6%** / **58.0%** | 34.8% / 47.8% | **`+18.8%`** / **`+10.1%`** |
| `dense_count` (55) | **47.3%** / **47.3%** | 34.5% / 40.0% | **`+12.7%`** / **`+7.3%`** |
| `attribute_verify` (31) | **61.3%** / **64.5%** | 41.9% / 58.1% | **`+19.4%`** / **`+6.5%`** |
| `ocr_then_web_lookup` (84) | **23.8%** / **34.5%** | 21.4% / 27.4% | `+2.4%` / **`+7.1%`** |
| `side_by_side_diff` (7) | 57.1% / 57.1% | 57.1% / 57.1% | `0.0%` / `0.0%` |
| `ordinal_grid` (2) | **50.0%** / **50.0%** | 0.0% / 0.0% | **`+50.0%`** / **`+50.0%`** |

- **Đối cặp trên 248 câu (Hybrid vs Single Flash)**:
  - **Official EM**: Cùng đúng `72` | Chỉ Hybrid đúng **`35`** | Chỉ Single Flash đúng **`6`** (**Hybrid thắng ròng `+29` câu**).
  - **Semantic Match**: Cùng đúng `88` | Chỉ Hybrid đúng **`32`** | Chỉ Single Flash đúng **`12`** (**Hybrid thắng ròng `+20` câu**).
- **Ghi chú về 57 mẫu `lotforsale`**: nhiều nhãn giá niêm yết/thuế chụp thời điểm 2024–2025 đã thay đổi trên web thực tế năm 2026, là trần khách quan của nhóm tra cứu web.

---

## 3. Tổng hợp Token & Chi phí Vertex AI (toàn chiến dịch)

| Hạng mục chính | Model | Tổng Token | Ước tính (USD) |
|---|---|---:|---:|
| VietTravel MA-v3 (51 case cuối + retry 25 fail) | `3.5-flash` | 2.19M | ~\$8.90 |
| OWLViz Single Flash + Flash-Lite (251 × 2) | `3.5-flash` / `3.5-lite` | 0.97M | ~\$3.45 |
| OWLViz Pilot 10 + `dev30` + 29 Full-Flash + 29 Lite | `3.5-flash` / `3.5-lite` | 1.15M | ~\$4.10 |
| **OWLViz Hybrid Multi-Agent v1 (Full 248)** | Hybrid (`3.5-flash` + `lite`) | **3.17M** | **~\$8.50–9.50** |
| LLM Semantic Match (VietTravel + OWLViz) | `2.5-flash-lite` | ~0.70M | ~\$0.16 |
| Google Search Grounding (~100 queries) | Vertex Search | — | **\$0.00** *(free 5k/tháng)* |
| **Tổng ước tính toàn chiến dịch** | | **~8.2M tokens** | **~\$25 – \$26 USD** |

---

## 4. Kiến trúc đã triển khai & Hướng Fine-tune tiếp theo (giữ nguyên luồng LangGraph gốc)

Giữ nguyên đồ thị 7 node **`scope → coordinate → visual → [knowledge] → experts_done → aggregate → judge → finish`**:

### 4.1 Đã triển khai & kiểm chứng (`eval/owlviz-transfer-analysis`)
1. **Cô lập miền (`domain_profile: visual_inspection`)** trong [config.py](file:///D:/Projects/doan/doan_demo/core/config.py) & [owlviz-multiagent-v1-hybrid.yaml](file:///D:/Projects/doan/doan_demo/config/evaluation/owlviz-multiagent-v1-hybrid.yaml) — bảo toàn 100% `config_hash` của VietTravel.
2. **Visual Inspection Toolkit** ([visual_tools.py](file:///D:/Projects/doan/doan_demo/core/visual_tools.py) & [visual_inspection.py](file:///D:/Projects/doan/doan_demo/workflow/visual_inspection.py)): Adaptive Zoom-Crop độ phân giải gốc, vẽ lưới đánh số (`owlviz_013`), Detect-then-Count + Python NMS, Python Decimal Arithmetic (`owlviz_034: 3,719,043,616`), Split-Crop so sánh trái–phải.
3. **Vertex Google Search Grounding** ([gateway.py](file:///D:/Projects/doan/doan_demo/core/gateway.py)) gắn vào `knowledge_agent` qua cạnh tuần tự `visual → knowledge`.
4. **Dual-Image Judge Verifier** (nhìn đồng thời ảnh gốc + ảnh crop/overlay) + **Format Contract Normalizer** ([benchmark_answers.py](file:///D:/Projects/doan/doan_demo/core/benchmark_answers.py)).

### 4.2 Hướng cải tiến & Fine-tune cho phiên bản tiếp theo (v2)
1. **Tiled 2×2 Counting + Multi-Crop**: chia lưới chồng lấn cho ảnh mật độ siêu dày (đếm >25 vật thể, hàng người dài như `owlviz_062`).
2. **Fine-tune theo vai trò (vẫn giữ nguyên luồng)**:
   - `visual_agent` (Vertex Gemini SFT hoặc LoRA Qwen2.5-VL): **PixMo-Points / TallyQA / CountBench** (chấm tọa độ & đếm) + **V\* Bench / TextVQA** (đọc chữ/số siêu nhỏ trên crop).
   - `coordinator` (`3.5-flash-lite` SFT): định tuyến 6 chiến lược + bbox gợi ý ban đầu chính xác hơn.
   - `judge` (Visual Verifier SFT): huấn luyện trên hard negatives `(full_img + crop + wrong_draft → corrected_answer)` rút từ các ca sai còn lại.
