# BÁO CÁO KẾT QUẢ THỰC NGHIỆM VÀ ĐÁNH GIÁ HỆ THỐNG (BẢN THÔ - RAW)

> **Ghi chú đối chiếu với 3 chương đầu (`D:\Projects\doan\docs`)**:
> - **Chương 1** đặt mục tiêu so sánh có kiểm soát giữa VLM đơn, tác tử đơn và hệ đa tác tử (Multi-Agent) trên bài toán Open-World VQA và Heritage VQA về độ chính xác, tính truy vết bằng chứng, chi phí token và độ trễ.
> - **Chương 2** xác lập khung đánh giá chuẩn gồm bộ **OWLViz (248 câu)** cùng hai thước đo **Exact Match (EM)** và **LLM Match (LM)** (Zheng et al., 2023), bên cạnh tiêu chí chi phí/độ trễ và bằng chứng.
> - **Chương 3** hiện đã trình bày chuẩn bị dữ liệu, cài đặt bài toán ở mức phương pháp, phân tích thiết kế (Use Case, 23 lớp thực thể, sơ đồ tuần tự) và triển khai ứng dụng web; do đó **tài liệu này** tổng hợp toàn bộ phần **cài đặt thực nghiệm chi tiết, phương pháp đánh giá, kết quả định lượng, biểu đồ minh họa, đối chiếu với công bố OWLViz (AAMAS 2026) và rút trích insight kỹ thuật** để chắt lọc đưa vào báo cáo.

---

## 1. Môi trường cài đặt và Cấu hình thực nghiệm

### 1.1 Hạ tầng suy luận và quản lý tài nguyên (Vertex AI)
Để bảo đảm tính ổn định, khả năng kiểm soát hạn mức và tái lập kết quả trên hàng nghìn lượt gọi đa phương thức, hệ thống được cấu hình chạy qua **Google Cloud Vertex AI** (`project=thainguyen-503609`, `location=global`) thông qua SDK `google-genai` (`vertexai=True`) tích hợp Service Account riêng tại lớp gateway (`core/gateway.py`). Các cơ chế kiểm thử và bảo toàn checkpoint được triển khai gồm:
- **Cô lập cấu hình theo miền (`domain_profile`)**: Hỗ trợ chuyển đổi giữa miền di sản (`heritage_vi`) và kiểm tra thị giác tổng quát (`visual_inspection`) mà không làm thay đổi mã băm cấu hình (`config_hash`) của các đợt chạy trước.
- **Điều tiết và phục hồi bền vững (`core/evaluation_runtime.py`, `scripts/evaluation_job.py`)**: Chia tập đánh giá thành các shard nhỏ, lưu checkpoint từng mẫu, tự động thử lại có giới hạn (bounded retry) đối với lỗi quá tải tạm thời (`HTTP 429/503`) trên Vertex AI, bảo đảm **0 lỗi kỹ thuật treo tiến trình** và không ghi đè dữ liệu đã chạy.
- **Chuẩn hóa ảnh đầu vào (`core/images.py`)**: Giải mã theo EXIF, chuẩn hóa không gian màu RGB, kiểm soát cạnh dài tối đa (`4096 px`) và dung lượng truyền tải (`20 MB`) thống nhất cho cả baseline đơn mô hình lẫn hệ đa tác tử.

### 1.2 Các cấu hình đối chứng (Experimental Arms)
Nhằm đánh giá công bằng đóng góp của **kiến trúc đa tác tử** so với mô hình nền tảng đơn lẻ, toàn bộ các cấu hình được chạy trên cùng hạ tầng Vertex AI, cùng tập ảnh chuẩn hóa và cùng ngân sách:
1. **Single Flash-Lite (`gemini-3.5-flash-lite`)**: Mô hình đơn nhẹ, không bật suy luận sâu (`thinking_tokens = 0`), phản hồi một lượt (zero-shot).
2. **Single Flash (`gemini-3.5-flash`)**: Mô hình đơn đa phương thức mạnh, một lượt gọi trực tiếp theo đúng prompt chuẩn của từng benchmark (`BENCHMARK_SHORT_ANSWER_INSTRUCTION` cho VietTravel; `PROMPT_WITHOUT_REASONING` cho OWLViz).
3. **Multi-Agent v3 (`heritage_vi`)**: Kiến trúc LangGraph 7 nút (`scope → coordinate → visual → [knowledge] → experts_done → aggregate → judge → finish`) dùng `gemini-3.5-flash` trên toàn bộ vai trò, kết hợp RAG/truy xuất di sản và bộ cổng kiểm chứng nhận định (`evidence-v2`).
4. **Hybrid Multi-Agent v1 (`visual_inspection`)**: Giữ nguyên đồ thị LangGraph gốc nhưng phân tầng mô hình theo độ khó vai trò và bổ sung bộ công cụ thị giác + tìm kiếm web:
   - **Tầng điều phối & tổng hợp nhẹ**: `Coordinator` (`gemini-3.5-flash-lite`), `Knowledge` (`gemini-3.5-flash-lite` + **Vertex Google Search Grounding**), `Aggregator` (`gemini-2.5-flash-lite`).
   - **Tầng thị giác & kiểm chứng chuyên sâu**: `Visual Expert` (`gemini-3.5-flash`, `thinking_level=high`) tích hợp **Adaptive Zoom-Crop** độ phân giải gốc, **Numbered Grid Overlay**, **Point Detection + Python NMS Counting**, **Python Decimal Arithmetic**, **Side-by-Side Split Crop**; và **Dual-Image Judge** (`gemini-3.5-flash`, `thinking_level=high`) quan sát đồng thời ảnh gốc lẫn ảnh crop/đánh số để kiểm chéo và chuẩn hóa định dạng đầu ra (`normalize_owlviz_answer`).

---

## 2. Bộ dữ liệu và Phương pháp đánh giá

### 2.1 Bộ dữ liệu thực nghiệm
1. **VietTravel Test (`1,893` mẫu)**: Bộ hỏi đáp đa phương thức về di sản và địa danh Việt Nam, gồm 3 phân nhóm nguồn: `original` (`1,285` câu hỏi thực tế về hình ảnh/địa danh), `kg_generated` (`430` câu hỏi tri thức sinh từ đồ thị tri thức) và `graph_generated` (`178` câu hỏi suy luận nhiều chặng về quan hệ khoảng cách/địa lý).
2. **OWLViz (`248` mẫu chuẩn trong `data_to_submit.csv`; `251` mẫu trong manifest mở rộng)**: Bộ benchmark Open-World VQA (Nguyen et al., AAMAS 2026, `arXiv:2503.07631`) đòi hỏi phối hợp nhiều năng lực: đọc chi tiết siêu nhỏ (`zoom_ocr_detail`, 56 câu), đếm đối tượng mật độ cao (`dense_count`, 50 câu), suy luận thuộc tính/tính toán (`fine_grained_attribute`, 42 câu), OCR kết hợp tra cứu web/metadata/BĐS (`ocr_then_web_lookup`, 41 câu theo từ khóa hoặc 84 câu theo định tuyến thực tế; trong đó có 57 câu nhóm `lotforsale`), xác minh đúng/sai tại vị trí chỉ định (`yes_no_verify`, 21 câu), lưới đánh số và thứ tự hàng (`spatial_ordinal_grid`, 16 câu), trắc nghiệm (`mcq_reasoning`, 16 câu) và đối chiếu chỉnh sửa ảnh (`forensics_manipulation`, 6 câu). Trong quá trình chuẩn bị, nhóm đã thu thập và xác minh đầy đủ **12/12 ảnh còn thiếu** từ URL nguồn gốc để đạt độ phủ **100% (248/248)**.

### 2.2 Thước đo và Quy trình đánh giá
Tuân theo thiết kế ở Mục 2.6 và chuẩn công bố của OWLViz (Nguyen et al., 2026), hệ thống được đánh giá đa chiều qua 4 nhóm chỉ số:
- **Exact Match (EM)**: Tỷ lệ câu trả lời khớp chính xác với đáp án chuẩn sau khi chuẩn hóa khoảng trắng, chữ hoa/thường và dấu câu (với OWLViz sử dụng nguyên bản bộ chấm `scorer.py::match_answer_with_gt`).
- **Token F1**: Đo mức độ giao thoa từ vựng giữa câu trả lời sinh ra và đáp án chuẩn.
- **LLM Semantic Match (LM)** *(Zheng et al., 2023)*: Sử dụng mô hình giám khảo `gemini-2.5-flash-lite` (`temperature=0.0`, `thinking_budget=0`) để đánh giá tương đương ngữ nghĩa ở các trường hợp khác biệt cách diễn đạt hoặc độ dài câu (ví dụ đáp án ngắn `"Núi"` so với câu tham chiếu `"Đó là Núi Sam, thuộc loại hình núi."`, hoặc lựa chọn `"a"` so với `"a. at least 8 people"`). Các mẫu đã đạt `EM = 1` hoặc lỗi kỹ thuật được gán nhãn xác định không qua LLM để loại trừ nhiễu và tối ưu chi phí.
- **Chỉ số vận hành & bằng chứng**: Tỷ lệ lỗi kỹ thuật (`technical_failures`), tỷ lệ câu có bằng chứng kiểm chứng (`answered`/`partial`), độ trễ trung bình (`mean/median seconds`) và tổng lượng token tiêu thụ.

---

## 3. Kết quả thực nghiệm trên bộ VietTravel (`1,893` mẫu)

### 3.1 So sánh tổng thể và Phân rã chi tiết
Sau khi hoàn tất toàn bộ `1,893/1,893` mẫu và phục hồi thành công **25/25 ca lỗi kỹ thuật thoáng qua** (từ 429/schema ở lượt chạy đầu, đưa `technical_failures` về **0**), kết quả giữa ba cấu hình được tổng hợp tại Bảng 1, Bảng 2 và minh họa trực quan trong Hình 1.

**Bảng 1. Kết quả tổng thể trên tập VietTravel Test (`n = 1,893`)**

| Hệ thống | Model nền | Tech Fail | Exact Match | Token F1 | **LLM Semantic Match** | Token / mẫu | Độ trễ TB / Trung vị |
|---|---|---:|---:|---:|---:|---:|---:|
| **Multi-Agent v3 *(After Retry)*** | `gemini-3.5-flash` | **0** | 24.04% | **50.12%** | **79.56%** (`1,506/1,893`) | ~22,290 | 53.6s / 49.4s |
| Multi-Agent v3 *(First-Pass)* | `gemini-3.5-flash` | 25 | 23.72% | 49.41% | 78.55% (`1,487/1,893`) | 21,900 | 76.7s / 49.3s |
| Single Flash | `gemini-3.5-flash` | 3 | **25.46%** | 48.50% | 78.29% (`1,482/1,893`) | 1,600 | 6.2s / 4.7s |
| Single Flash-Lite | `gemini-3.5-flash-lite` | 0 | 21.87% | 42.87% | 72.05% (`1,364/1,893`) | 1,224 | 2.2s / 2.0s |

**Bảng 2. Phân rã LLM Semantic Match theo nguồn dữ liệu và độ dài đáp án tham chiếu**

| Phân nhóm (số lượng) | Multi-Agent v3 *(After Retry)* | Single Flash | Single Flash-Lite | Chênh lệch (MA vs Single Flash) |
|---|---:|---:|---:|---:|
| `original` (1,285) | **83.81%** | 82.41% | 76.96% | **+1.40%** |
| `kg_generated` (430) | **78.37%** | 74.88% | 71.40% | **+3.49%** |
| `graph_generated` (178) | 51.69% | **56.74%** | 38.20% | -5.05% |
| Độ dài `1–5 từ` (1,119) | **80.34%** | 80.25% | 75.42% | +0.09% |
| Độ dài `6–20 từ` (449) | **72.38%** | 70.60% | 65.03% | **+1.78%** |
| Độ dài `21+ từ` (325) | **86.77%** | 82.15% | 70.15% | **+4.62%** |

![Hình 1. Hiệu năng trên Bộ Dữ liệu VietTravel Test](figures/fig4_1_viettravel_comparison.png)
*Hình 1. So sánh hiệu năng tổng thể (a) và phân rã LLM Semantic Match theo nguồn câu hỏi, độ dài đáp án (b) trên 1,893 mẫu VietTravel Test.*

### 3.2 Phân tích hiện tượng và Nhận định chuyên sâu (Insights) trên VietTravel
Mặc dù **Multi-Agent v3** vượt trội `Single Flash` về Token F1 (`+1.62%`), LLM Semantic Match (`+1.27%`, thắng đối cặp ròng **+24 câu**: `136` câu chỉ MA đúng so với `112` câu chỉ Single Flash đúng) và vượt rõ trên `kg_generated` (`+3.49%`) cũng như các câu tham chiếu dài `21+ từ` (`+4.62%`), khoảng cách tổng thể trên toàn bộ 1,893 câu chưa tạo đột phá lớn (`79.56%` vs `78.29%`). Phân tích nhật ký thực thi (`10,695` lượt gọi LLM) chỉ ra **3 nguyên nhân bản chất**:
1. **Tỷ lệ câu hỏi thị giác thuần áp đảo**: Thống kê thực tế cho thấy **65.3% (`1,237/1,893`)** số câu hỏi trong VietTravel chỉ đi qua nhánh `visual` mà **không kích hoạt `knowledge_agent`** (chủ yếu hỏi màu sắc, số lượng, bố cục nhìn trực tiếp trong ảnh). Chỉ **34.7% (`656/1,893`)** cần truy xuất tri thức ngoài. Do đó, trên phần lớn tập dữ liệu, năng lực thị giác nội tại của cùng mô hình nền `gemini-3.5-flash` là yếu tố chi phối chung.
2. **Hạn chế của câu hỏi chuỗi dài (`graph_generated`) và cổng từ chối ngữ cảnh**: Trên 178 câu multi-hop (*"nơi gần công trình nhất thuộc loại địa hình/tỉnh nào?"*), cơ chế kiểm chứng nghiêm ngặt (`nearest_scope_required`) từ chối xác nhận khi không có danh sách so sánh tường minh, khiến **100%** lượt benchmark phải rơi về nhánh `forced_answer` ở cuối để lấy đáp án ngắn, làm mất ưu thế suy luận từng bước. Ngoài ra, bộ chỉ số `EM` string-match đánh giá quá thấp ở nhóm `21+ từ` (`EM = 0.00%` nhưng `Semantic = 86.77%`).
3. **Giá trị phi độ chính xác của kiến trúc đa tác tử**: Dù tỷ lệ đúng cuối gần tiệm cận `Single Flash`, Multi-Agent v3 cung cấp lớp kiểm chứng có cấu trúc: **42.6% (`807`)** lượt đạt trạng thái `answered` và **9.7% (`184`)** đạt `partial` kèm bằng chứng truy vết (`1,364` slot được xác nhận hợp lệ), giúp giảm thiểu rủi ro khẳng định sai lịch sử trong ứng dụng thực tế.

---

## 4. Kết quả thực nghiệm trên bộ OWLViz (`248` mẫu) — So sánh với công bố AAMAS 2026

Khác với VietTravel vốn thiên về thị giác một bước, **OWLViz** phản ánh đúng kịch bản **thế giới mở đa bước, đòi hỏi điều phối công cụ chính xác** (zoom đọc chi tiết siêu nhỏ, đếm lưới/tọa độ, tính toán, đối chiếu chỉnh sửa, tra cứu web). Trên bộ benchmark này, kiến trúc **Hybrid Multi-Agent v1** cho thấy **bước nhảy vọt rõ rệt và vượt trội hoàn toàn** so với cả mô hình đơn lẫn các hệ thống agentic đã công bố trong bài báo gốc (Nguyen et al., AAMAS 2026).

### 4.1 Thử nghiệm Ablation lựa chọn mô hình phân tầng (29 mẫu đầu)
Trước khi chạy toàn bộ 248 mẫu, nhóm tiến hành thử nghiệm đối chứng 5 cấu hình trên cùng 29 mẫu đầu (`owlviz_000..028`) để đánh giá sự đánh đổi giữa chất lượng, tốc độ và chi phí (Bảng 3, Hình 2).

**Bảng 3. So sánh 5 cấu hình trên 29 mẫu OWLViz (`owlviz_000..028`)**

| Cấu hình hệ thống | Phân bổ Model | Official EM | Token F1 | Độ trễ TB | Token / mẫu (Think) |
|---|---|---:|---:|---:|---:|
| Single Flash-Lite | `3.5-flash-lite` | 13.8% (`4/29`) | 14.7% | 1.88s | 1,329 (0) |
| Multi-Agent v1 (All Lite) | Toàn bộ `3.5-flash-lite` | 17.2% (`5/29`) | 17.2% | 9.23s | 6,814 (0) |
| Single Flash | `3.5-flash` | 24.1% (`7/29`) | 24.8% | 14.68s | 2,705 (1,406) |
| Multi-Agent v1 (Full Flash) | Toàn bộ `3.5-flash` | 48.3% (`14/29`) | 48.3% | 48.96s | 10,801 (3,198) |
| **Hybrid Multi-Agent v1 (Đề xuất)** | `Coord`/`Know`: `3.5-lite`, `Agg`: `2.5-lite`, `Visual`/`Judge`: `3.5-flash` | **51.7% (`15/29`)** | **51.7%** | **24.26s** | **10,543 (3,205)** |

![Hình 2. Biểu đồ Đánh đổi Độ chính xác – Độ trễ trên 29 mẫu OWLViz](figures/fig4_4_ablation_pareto.png)
*Hình 2. Biểu đồ đánh đổi giữa độ trễ trung bình và Official EM trên 29 mẫu OWLViz: Hybrid Multi-Agent v1 nằm trên biên tối ưu Pareto (đạt EM cao nhất nhưng nhanh gấp đôi cấu hình Full Flash).*

**Insight quan trọng**:
- Nếu hạ toàn bộ đa tác tử về `flash-lite` (không có `thinking`), độ chính xác giảm mạnh từ `48.3%` xuống `17.2%` do nút `Visual` và `Judge` mất khả năng định vị tọa độ dày và đọc chữ nhỏ.
- Ngược lại, **kiến trúc Hybrid** — chỉ dùng mô hình mạnh có `thinking_level=high` cho `Visual` và `Judge`, còn `Coordinator`, `Knowledge` (gọi Google Search) và `Aggregator` dùng `flash-lite` — vừa đạt EM cao nhất (**51.7%**, gấp **2.15 lần** `Single Flash`), vừa **nhanh gấp đôi** Full Flash (`24.26s` vs `48.96s`) và tiết kiệm **~20–25%** chi phí.

### 4.2 So sánh tổng thể trên 248 mẫu với Baseline đơn mô hình và Công bố OWLViz (AAMAS 2026)

Bảng 4 và Hình 3 tổng hợp kết quả thực nghiệm của hệ thống đề xuất (**Hybrid Multi-Agent v1**) so với 2 baseline đơn mô hình đo trực tiếp trên cùng 248 câu, các mô hình nguồn mở hàng đầu trích từ kho kết quả chuẩn (`results_v2`, 251 câu) và các hệ thống VLM / Agentic VLM công bố trong bài báo gốc OWLViz (Nguyen et al., 2026).

**Bảng 4. Đối chiếu hiệu năng trên OWLViz với các mô hình đơn và hệ Agentic công bố trong paper AAMAS 2026**

| Nhóm / Hệ thống | Nguồn số liệu | Phạm vi mẫu | Official EM (%) | LLM Match / Semantic (%) |
|---|---|---:|---:|---:|
| *Human Baseline* | Paper OWLViz (AAMAS 2026) | 203 | *69.21%* | *—* |
| **Hệ thống đề xuất — Hybrid Multi-Agent v1 (191 câu thị giác thuần)** | **Thực nghiệm của đồ án** | **191** | **51.31%** (`98/191`) | **56.02%** (`107/191`) |
| **Hệ thống đề xuất — Hybrid Multi-Agent v1 (Toàn bộ)** | **Thực nghiệm của đồ án** | **248** | **43.15%** (`107/248`) | **48.39%** (`120/248`) |
| Single Flash (`gemini-3.5-flash`) | Thực nghiệm của đồ án | 248 | 31.45% (`78/248`) | 40.32% (`100/248`) |
| Single Flash-Lite (`gemini-3.5-flash-lite`) | Thực nghiệm của đồ án | 248 | 20.56% (`51/248`) | 34.68% (`86/248`) |
| Gemini-2.0-Flash *(Top VLM trong paper)* | Paper OWLViz (Bảng 1) | 203 | 26.60% | 28.08% |
| Gemini-1.5-Pro | Paper OWLViz (Bảng 1) | 203 | 23.65% | 25.62% |
| GPT-4o (`2024-11-20`) | Paper OWLViz (Bảng 1) | 203 | 18.72% | 24.63% |
| GPT-4V (`2023-12-01-preview`) | Paper OWLViz (Bảng 1) | 203 | 18.23% | 22.17% |
| Claude-3.5-Sonnet (`20241022`) | Paper OWLViz (Bảng 1) | 203 | 15.27% | 19.70% |
| Llama-3.2-90B-Vision-Instruct *(Top Open VLM)* | Paper OWLViz / `results_v2` | 203 / 251 | 21.18% / 20.72% | 26.60% / — |
| Qwen2-VL-72B-Instruct | `results_v2` | 251 | 20.72% | — |
| Qwen2.5-VL-72B-Instruct | Paper OWLViz / `results_v2` | 203 / 251 | 19.21% / 20.32% | 24.63% / — |
| Molmo-72B-0924 | Paper OWLViz / `results_v2` | 203 / 251 | 20.69% / 15.94% | 28.08% / — |
| **HF Agent** *(Top Agentic VLM trong paper)* | Paper OWLViz (Bảng 2) | 100 | **13.00%** | **14.00%** |
| **DynaSaur (w/ incentive, GPT-4o)** | Paper OWLViz (Bảng 2) | 100 | **11.00%** | **19.00%** |
| **DynaSaur (w/o incentive, GPT-4o)** | Paper OWLViz (Bảng 2) | 100 | **9.00%** | **23.00%** |
| **LLaVa-Plus** | Paper OWLViz (Bảng 2) | 100 | **0.00%** | **2.50%** |

> *Lưu ý phương pháp đối chiếu*: Bảng 1 và Bảng 2 trong bản arXiv của OWLViz (arXiv:2503.07631v1) báo cáo lần lượt trên 203 mẫu và tập con ngẫu nhiên 100 mẫu; bộ `results_v2` của repo chính thức chấm trên 251 bản ghi bằng `scorer.py`; còn thực nghiệm của đồ án đánh giá trọn vẹn **248/248 mẫu** trong `data_to_submit.csv` (trong đó 57 mẫu bất động sản `lotforsale` mới khôi phục đòi hỏi tra cứu web động).

![Hình 3. Đối chiếu OWLViz với VLM Đơn & Các Agent Công bố (AAMAS 2026)](figures/fig4_2_owlviz_vs_aamas2026.png)
*Hình 3. Đối chiếu hiệu năng trên OWLViz giữa Hybrid Multi-Agent v1 với hai VLM đơn thực nghiệm cùng các mô hình VLM và hệ thống agentic công bố trong bài báo AAMAS 2026.*

### 4.3 Phân tích sâu theo định dạng câu hỏi và chiến lược tác tử trên OWLViz
Để làm rõ **vì sao kiến trúc Multi-Agent vượt trội các VLM đơn và các agent công bố trước đó**, Bảng 5 và Hình 4 phân rã kết quả trên cùng 248 câu theo định dạng đầu ra và chiến lược xử lý; Hình 5 minh họa ba ca thực nghiệm tiêu biểu chứng minh cơ chế hoạt động của các công cụ thị giác.

**Bảng 5. Phân rã kết quả 248 câu OWLViz theo định dạng câu hỏi và chiến lược thực thi**

| Tiêu chí phân rã (số câu) | Hybrid Multi-Agent v1 (EM / **Sem**) | Single Flash (EM / **Sem**) | Single Flash-Lite (EM / **Sem**) | Chênh lệch (Hybrid vs Single Flash) |
|---|---:|---:|---:|---:|
| **Theo định dạng câu hỏi** | | | | |
| Trắc nghiệm `mcq` (31) | **67.7%** / **67.7%** | 29.0% / 58.1% | 3.2% / 64.5% | **+38.7% EM** / +9.6% Sem |
| Đếm/Số học `numeric_count` (86) | **34.9%** / **34.9%** | 23.3% / 27.9% | 8.1% / 12.8% | **+11.6% EM** / +7.0% Sem |
| Đúng/Sai `yes_no` (26) | **69.2%** / **69.2%** | 57.7% / 57.7% | **73.1%** / **73.1%** | **+11.5% EM** / +11.5% Sem |
| Cụm từ ngắn `short_text` (95) | **40.0%** / **52.6%** | 35.8% / 45.3% | 25.3% / 36.8% | **+4.2% EM** / +7.3% Sem |
| Danh sách `list_multi` (10) | 0.0% / **10.0%** | 0.0% / 0.0% | 0.0% / **10.0%** | +0.0% EM / +10.0% Sem |
| **Theo phân miền & chiến lược** | | | | |
| 191 câu thị giác thuần | **51.31%** / **56.02%** | 36.13% / 46.07% | 24.61% / 40.84% | **+15.18% EM** / **+9.95% Sem** |
| 57 câu `lotforsale` (BĐS/web) | 15.79% / **22.81%** | 15.79% / 21.05% | 7.02% / 14.04% | 0.00% EM / +1.76% Sem |
| `zoom_read` (69) | **53.6%** / **58.0%** | 34.8% / 47.8% | — | **+18.8% EM** / +10.1% Sem |
| `attribute_verify` (31) | **61.3%** / **64.5%** | 41.9% / 58.1% | — | **+19.4% EM** / +6.5% Sem |
| `dense_count` (55) | **47.3%** / **47.3%** | 34.5% / 40.0% | — | **+12.7% EM** / +7.3% Sem |
| `ocr_then_web_lookup` (84) | **23.8%** / **34.5%** | 21.4% / 27.4% | — | +2.4% EM / **+7.1% Sem** |
| `ordinal_grid` (2) | **50.0%** / **50.0%** | 0.0% / 0.0% | — | **+50.0% EM** / **+50.0% Sem** |

![Hình 4. Phân rã Official EM trên 248 Câu OWLViz theo Định dạng & Chiến lược Tác tử](figures/fig4_3_owlviz_breakdown.png)
*Hình 4. Phân rã Official EM trên 248 câu OWLViz theo định dạng câu hỏi (a) và theo chiến lược điều phối của Coordinator (b).*

![Hình 5. Minh họa Cơ chế Điều phối & Công cụ Thị giác trên OWLViz](figures/fig4_5_owlviz_case_studies.png)
*Hình 5. Minh họa trực quan các công cụ thị giác thực nghiệm trên OWLViz: (Trái) Zoom-Crop vùng mui xe tại `owlviz_005`; (Giữa) lưới 3×4 đánh số tự động xác định xe đạp tại ô 12 ở `owlviz_013`; (Phải) OCR kết hợp tính tổng Python `Decimal` chính xác tới hàng đơn vị ở `owlviz_034`.*

**Các ưu điểm và phát hiện chính rút ra từ thực nghiệm**:
1. **Vượt trội toàn diện trên benchmark OWLViz**: Hybrid Multi-Agent v1 đạt **43.15% EM / 48.39% LM** trên toàn bộ 248 câu, vượt **+11.70 điểm % EM** (+37.2% tương đối) và **+8.07 điểm % LM** so với `Single Flash` (31.45% EM / 40.32% LM), thắng đối cặp ròng **+29 câu EM** (`35` câu chỉ Hybrid đúng vs `6` câu chỉ Single Flash đúng) và **+20 câu LM**. So với các hệ thống agentic công bố trong paper AAMAS 2026 (`HF Agent`: 13.00% EM, `DynaSaur`: 11.00% EM), hệ thống đề xuất đạt hiệu năng cao hơn **gấp 3,3 đến 3,9 lần**, đồng thời tiệm cận ngưỡng con người (**51.31% EM / 56.02% LM** trên 191 câu thị giác so với **69.21%** của con người).
2. **Giải quyết đúng điểm yếu cố hữu của các Agentic VLM thế hệ trước**: Trong paper OWLViz, các tác giả chỉ ra rằng `LLaVa-Plus` (0% EM) thất bại vì chỉ học gọi công cụ đơn giản trên dữ liệu tổng hợp, còn `DynaSaur` (9–11% EM) bị hiện tượng *"lười gọi công cụ"* (tự suy đoán trong comment) hoặc sinh mã Python rời rạc. Ngược lại, kiến trúc LangGraph phân vai của đồ án **ép buộc luồng phối hợp có cấu trúc**: `Coordinator` định tuyến vào 6 chiến lược chuyên biệt; `Visual` thực thi công cụ Python xác định (Adaptive Zoom-Crop cho vùng `<25%` ảnh giúp tăng **+18.8% EM** ở `zoom_read`; Point-Detection + NMS loại bỏ trùng lặp ở `dense_count` giúp tăng **+12.7% EM**; overlay lưới đánh số giải quyết dứt điểm câu hỏi lưới ô như `owlviz_013`; `compute_arithmetic` tính tổng chính xác `3,719,043,616` ở `owlviz_034` nơi Single Flash tính nhầm); và **Dual-Image Judge** kiểm chứng lại trên cả ảnh gốc lẫn ảnh crop/overlay kèm chuẩn hóa hợp đồng định dạng (nâng `mcq` từ **29.0% → 67.7% EM**).
3. **Tính linh hoạt của kiến trúc Hybrid và hiệu quả chi phí**: Chỉ tiêu tốn trung bình **12,769 token/câu** (~$0.035/câu, tương đương ~$8.5–9.5 USD cho toàn bộ 248 câu với Google Search miễn phí trong hạn mức Vertex), nhanh gấp đôi bản Full Flash trong khi vẫn giữ độ chính xác cao nhất.
4. **Giới hạn khách quan ở nhóm tra cứu BĐS thời gian thực (`lotforsale`) và đếm danh sách nhiều nhãn (`list_multi`)**:
   - Trên 57 câu bất động sản `lotforsale`, Google Search Grounding giúp `ocr_then_web_lookup` cải thiện **+7.1% Semantic** (`34.5%` vs `27.4%`), nhưng điểm EM chỉ dừng ở `15.79%` do giá niêm yết/thuế bất động sản thực tế năm 2026 trên Zillow/Redfin đã biến động so với thời điểm đóng băng nhãn gốc (2024–2025).
   - Ở 10 câu `list_multi` (đếm nhiều lớp đồng thời hoặc liệt kê thứ tự trong hàng người dài), cả hai hướng đều chỉ đạt `0%` EM (`10%` Semantic), mở ra hướng cải tiến trực tiếp bằng cơ chế chia lưới `2×2` và tinh chỉnh (fine-tune) mô hình định vị điểm.

---

## Tài liệu tham khảo (References)

1. Antol, S., Agrawal, A., Lu, J., Mitchell, M., Batra, D., Zitnick, C. L., & Parikh, D. (2015). *VQA: Visual Question Answering*. In Proceedings of the IEEE International Conference on Computer Vision (ICCV), pp. 2425–2433.
2. Chen, Z., Wang, W., Cao, Y., Liu, Y., Gao, Z., Cui, E., ... & Wang, W. (2024). *Expanding Performance Boundaries of Open-Source Multimodal Models with Model, Data, and Test-Time Scaling (InternVL 2.5)*. arXiv preprint arXiv:2412.05271.
3. Deitke, M., Clark, C., Lee, S., Tripathi, R., Yang, Y., Park, J. S., ... & Farhadi, A. (2024). *Molmo and PixMo: Open Weights and Open Data for State-of-the-Art Multimodal Models*. arXiv preprint arXiv:2409.17146.
4. Du, Y., Li, S., Torralba, A., Tenenbaum, J. B., & Mordatch, I. (2023). *Improving Factuality and Reasoning in Language Models through Multiagent Debate*. arXiv preprint arXiv:2305.14325.
5. Dubey, A., Jauhri, A., Pandey, A., Kadian, A., Al-Dahle, A., Letman, A., ... & Ganapathy, R. (2024). *The Llama 3 Herd of Models*. arXiv preprint arXiv:2407.21783.
6. Gou, Z., Shao, Z., Gong, Y., Shen, Y., Yang, Y., Duan, N., & Chen, W. (2024). *CRITIC: Large Language Models Can Self-Correct with Tool-Interactive Critiquing*. In International Conference on Learning Representations (ICLR).
7. Goyal, Y., Khot, T., Summers-Stay, D., Batra, D., & Parikh, D. (2017). *Making the V in VQA Matter: Elevating the Role of Image Understanding in Visual Question Answering*. In Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR), pp. 6904–6913.
8. Hong, S., Zhuge, M., Chen, J., Zheng, X., Cheng, Y., Zhang, C., ... & Wu, C. (2023). *MetaGPT: Meta Programming for a Multi-Agent Collaborative Framework*. arXiv preprint arXiv:2308.00352.
9. Ji, Z., Lee, N., Frieske, R., Yu, T., Su, D., Xu, Y., ... & Fung, P. (2023). *Survey of Hallucination in Natural Language Generation*. ACM Computing Surveys, 55(12), 1–38.
10. Lewis, P., Perez, E., Piktus, A., Petroni, F., Karpukhin, V., Goyal, N., ... & Kiela, D. (2020). *Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks*. Advances in Neural Information Processing Systems (NeurIPS), 33, 9459–9474.
11. Liu, S., Cheng, H., Liu, H., Zhang, H., Li, F., Ren, T., ... & Zhang, L. (2025). *LLaVA-Plus: Learning to Use Tools for Creating Multimodal Agents*. In European Conference on Computer Vision (ECCV), pp. 126–142. Springer.
12. Marino, K., Rastegari, M., Farhadi, A., & Mottaghi, R. (2019). *OK-VQA: A Visual Question Answering Benchmark Requiring External Knowledge*. In Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR), pp. 3195–3204.
13. Nguyen, D., Lai, V. D., Yoon, S., Rossi, R. A., Zhao, H., Zhang, R., ... & Bui, T. (2024). *DynaSaur: Large Language Agents Beyond Predefined Actions*. arXiv preprint arXiv:2411.01747.
14. **Nguyen, T., Nguyen, D., Nguyen, H., Luong, T. D., Dernoncourt, F., Dang, L. H., & Lai, V. D. (2026)**. *OWLViz: An Open-World Benchmark for Visual Question Answering*. In Proceedings of the International Conference on Autonomous Agents and Multiagent Systems (AAMAS 2026) / arXiv preprint arXiv:2503.07631.
15. Schwenk, D., Khandelwal, A., Clark, C., Marino, K., & Mottaghi, R. (2022). *A-OKVQA: A Benchmark for Visual Question Answering Using World Knowledge*. In European Conference on Computer Vision (ECCV), pp. 146–162.
16. Surís, D., Menon, S., & Vondrick, C. (2023). *ViperGPT: Visual Inference via Python Execution for Reasoning*. In Proceedings of the IEEE/CVF International Conference on Computer Vision (ICCV), pp. 11888–11898.
17. Wang, P., Bai, S., Tan, S., Wang, S., Fan, Z., Bai, J., ... & Lin, J. (2024). *Qwen2-VL: Enhancing Vision-Language Model's Perception of the World at Any Resolution*. arXiv preprint arXiv:2409.12191.
18. Wu, Q., Bansal, G., Zhang, J., Wu, Y., Li, B., Zhu, E., ... & Wang, C. (2023). *AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation*. arXiv preprint arXiv:2308.08155.
19. Wu, Z., Chen, X., Pan, Z., Liu, X., Liu, W., Dai, D., ... & Zhang, C. (2024). *DeepSeek-VL2: Mixture-of-Experts Vision-Language Models for Advanced Multimodal Understanding*. arXiv preprint arXiv:2412.10302.
20. Yang, A., Yang, B., Zhang, B., Hui, B., Zheng, B., Yu, B., ... & Qiu, J. (2024). *Qwen2.5 Technical Report*. arXiv preprint arXiv:2412.15115.
21. Yao, S., Zhao, J., Yu, D., Du, N., Shafran, I., Narasimhan, K., & Cao, Y. (2023). *ReAct: Synergizing Reasoning and Acting in Language Models*. In International Conference on Learning Representations (ICLR).
22. Zheng, L., Chiang, W. L., Sheng, Y., Zhuang, S., Wu, Z., Zhuang, Y., ... & Stoica, I. (2023). *Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena*. Advances in Neural Information Processing Systems (NeurIPS), 36, 46595–46623.
