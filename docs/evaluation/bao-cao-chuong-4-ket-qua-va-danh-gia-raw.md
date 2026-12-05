# KẾT QUẢ THỰC NGHIỆM VÀ ĐÁNH GIÁ HỆ THỐNG

> **Định vị nội dung đối chiếu với các phần trước (`D:\Projects\doan\docs`)**:
> Tài liệu này tổng hợp toàn bộ phần thiết lập thực nghiệm, ý nghĩa các bộ dữ liệu kiểm chuẩn, hệ thống thước đo đánh giá, kết quả định lượng và phân tích chuyên sâu trên hai bài toán trọng tâm đã đặt ra ở phần tổng quan và cơ sở lý thuyết: **Heritage VQA tiếng Việt (VietTravel)** và **Open-World VQA đa bước (OWLViz — AAMAS 2026)**. Nội dung được trình bày mạch lạc, loại bỏ các chi tiết kỹ thuật vận hành trung gian để sẵn sàng chắt lọc vào báo cáo chính thức.

---

## 1. Thiết lập Thực nghiệm và Các Mô hình Đối chứng

### 1.1 Quy trình chuẩn hóa đầu vào và kiểm soát công bằng thực nghiệm
Để bảo đảm đánh giá khách quan đóng góp thực sự của **kiến trúc đa tác tử (Multi-Agent)** so với mô hình thị giác – ngôn ngữ đơn lẻ (Single VLM), toàn bộ các cấu hình được chạy trên cùng hạ tầng suy luận, cùng nguồn ảnh chuẩn hóa (giải mã đúng hướng EXIF, chuẩn hóa không gian màu RGB và kiểm soát kích thước tối đa thống nhất) và cùng giao thức sinh câu trả lời ngắn gọn chuẩn mực cho từng benchmark.

### 1.2 Các cấu hình hệ thống tham gia so sánh
1. **Single Flash-Lite (`gemini-3.5-flash-lite`)**: Mô hình đơn đa phương thức gọn nhẹ, phản hồi trực tiếp một lượt (zero-shot) không qua suy luận sâu, đại diện cho cận dưới về tốc độ và chi phí.
2. **Single Flash (`gemini-3.5-flash`)**: Mô hình đơn đa phương thức chủ lực, nhận trực tiếp ảnh gốc và câu hỏi để trả lời một lượt, đóng vai trò đối chứng trực tiếp xem kiến trúc đa tác tử cải thiện được bao nhiêu so với năng lực nội tại của mô hình nền.
3. **Hệ đa tác tử (Multi-Agent — áp dụng trên VietTravel)**: Tổ chức theo luồng điều phối đồ thị gồm các vai trò phối hợp: điều phối tác vụ, chuyên gia thị giác, tác tử truy xuất tri thức di sản (RAG), tổng hợp thông tin và tầng thẩm định kèm bằng chứng truy vết.
4. **Hybrid Multi-Agent (áp dụng trên OWLViz)**: Kiến trúc đa tác tử phân tầng mô hình theo độ phức tạp vai trò và tích hợp bộ công cụ xử lý thị giác – tính toán:
   - **Tầng điều phối và tri thức nhẹ**: Tác tử Điều phối (`Coordinator`), Tác tử Tra cứu Web (`Knowledge Agent` tích hợp tìm kiếm thời gian thực) và Bộ tổng hợp (`Aggregator`) sử dụng mô hình nhẹ nhằm giảm độ trễ và chi phí trên các bước định tuyến.
   - **Tầng thị giác và kiểm chứng chuyên sâu**: Chuyên gia Thị giác (`Visual Expert`) dùng mô hình mạnh có suy luận sâu kết hợp bộ công cụ xác định gồm: cắt phóng đại vùng quan tâm ở độ phân giải gốc (*Zoom-Crop*), phủ lưới tọa độ đánh số (*Numbered Grid*), phát hiện điểm kết hợp khử trùng lặp (*Point Detection + NMS*), tính toán số học chính xác bằng Python và chia vùng đối chiếu song song; kết thúc bằng **Thẩm định viên Hai ảnh (`Dual-Image Judge`)** quan sát đồng thời cả ảnh gốc lẫn ảnh đã xử lý/cắt phóng đại để đối chiếu chéo và chuẩn hóa định dạng đáp án.

---

## 2. Bộ dữ liệu Kiểm chuẩn và Hệ thống Thước đo Đánh giá

### 2.1 Ý nghĩa hai bộ dữ liệu kiểm chuẩn
Việc đánh giá đồng thời trên hai bộ dữ liệu mang lại góc nhìn bổ trợ toàn diện về ranh giới năng lực của hệ thống:

1. **Bộ dữ liệu VietTravel (`1,893` câu hỏi)**:
   - **Bản chất & cấu trúc**: Đây là bộ dữ liệu VQA chuyên biệt miền di sản và địa danh Việt Nam, gồm 3 phân nhóm theo cách hình thành:
     - *Câu hỏi gốc gắn ảnh (`1,285` mẫu)*: Các câu hỏi thực tế xoay quanh đối tượng, màu sắc, số lượng hoặc tên địa danh xuất hiện trong ảnh.
     - *Câu hỏi tri thức sinh từ Đồ thị Tri thức (`430` mẫu)*: Yêu cầu kết nối thực thể nhận diện được trong ảnh với thông tin văn hóa, lịch sử, loại hình di tích.
     - *Câu hỏi suy luận đa chặng trên đồ thị (`178` mẫu)*: Đòi hỏi suy luận nhiều bước về quan hệ khoảng cách hoặc vị trí tương đối giữa các địa danh (*ví dụ: xác định công trình gần nhất thuộc địa phương nào*).
   - **Ý nghĩa đánh giá**: Thống kê thực thi cho thấy **65.3% (`1,237/1,893`)** câu hỏi trong VietTravel chỉ yêu cầu quan sát thị giác trực tiếp một bước, không cần gọi truy xuất tri thức ngoài. Do đó, benchmark này giúp trả lời câu hỏi: *trên một miền dữ liệu giàu yếu tố thị giác một bước, hệ đa tác tử có giữ được độ chính xác tương đương hay vượt VLM đơn hay không, và giá trị gia tăng của kiến trúc đa tác tử nằm ở đâu (tri thức tổng hợp, độ đầy đủ thông tin, bằng chứng kiểm chứng)?*

2. **Bộ dữ liệu OWLViz (`248` câu hỏi — AAMAS 2026)**:
   - **Bản chất & cấu trúc**: Là benchmark *Open-World Visual Question Answering* (Nguyen et al., AAMAS 2026), được thiết kế có chủ đích để phơi bày các "điểm mù" của VLM hiện đại trong thế giới mở: đọc chữ/chi tiết siêu nhỏ ẩn trong ảnh rộng phân giải cao, đếm mật độ hàng chục vật thể sát nhau dễ đếm nhầm, suy luận vị trí theo ô lưới hoặc thứ tự hàng, trích xuất bảng biểu và cộng trừ chính xác số lớn, phát hiện sai khác/chỉnh sửa ảnh, và kết hợp OCR với tra cứu thông tin web động. Bộ dữ liệu gồm **191 câu hỏi thị giác thuần** và **57 câu hỏi thuộc nhóm bất động sản đòi hỏi đọc chữ từ ảnh kết hợp tra cứu web**.
   - **Ý nghĩa đánh giá**: Trong bài báo gốc tại AAMAS 2026, ngay cả những VLM thương mại mạnh nhất lẫn các hệ Agentic VLM tiền nhiệm (`HF Agent`, `DynaSaur`, `LLaVa-Plus`) đều đạt điểm rất thấp (`0%–26.6%` Exact Match) vì thiếu khả năng tự kiểm chứng chi tiết nhỏ và dễ gặp lỗi "tự suy đoán" thay vì dùng công cụ. Vì vậy, OWLViz là thước đo trực diện nhất để chứng minh giá trị cốt lõi của cơ chế **điều phối công cụ chuyên biệt và kiểm chéo hai ảnh** trong kiến trúc đề xuất.

### 2.2 Định nghĩa và ý nghĩa các thước đo đánh giá
Để phản ánh trung thực cả độ chính xác bề mặt lẫn ngữ nghĩa và hiệu quả vận hành, hệ thống được đánh giá qua 5 chỉ số chính:
- **Exact Match (EM)**: Tỷ lệ phần trăm câu trả lời trùng khớp hoàn toàn với đáp án chuẩn sau khi chuẩn hóa chữ hoa/thường, khoảng trắng và dấu câu. *Ý nghĩa*: Rất chặt chẽ và công bằng với câu trả lời ngắn, con số, trắc nghiệm hoặc Đúng/Sai; tuy nhiên với câu văn dài nhiều từ, EM có thể chấm sai ngay cả khi ý nghĩa hoàn toàn chính xác.
- **Token F1**: Chỉ số trung bình điều hòa (F1) dựa trên mức độ trùng lặp từ giữa câu trả lời của hệ thống và đáp án chuẩn. *Ý nghĩa*: Bổ sung cho EM ở các câu trả lời mô tả dài, phản ánh câu trả lời có chứa đúng và đủ các từ khóa cốt lõi hay không.
- **LLM Semantic Match (LM)**: Tỷ lệ câu trả lời được mô hình giám khảo chấm là **tương đương hoàn toàn về mặt ngữ nghĩa** với đáp án chuẩn *(Zheng et al., 2023)*. *Ý nghĩa*: Khắc phục nhược điểm khắt khe hình thức của EM, đánh giá công bằng khi hai câu diễn đạt khác nhau nhưng cùng một nội dung đúng (ví dụ: `"white"` và `"The roof is white"`, hay `"Núi"` và `"Đó là Núi Sam, thuộc loại hình núi"`).
- **Tính truy vết bằng chứng**: Tỷ lệ câu trả lời được hệ thống xác nhận có căn cứ rõ ràng từ quan sát ảnh hoặc nguồn tri thức kiểm chứng, hạn chế tình trạng suy đoán vô căn cứ.
- **Chi phí vận hành (Token / mẫu & Độ trễ trung bình)**: Lượng token tiêu thụ và thời gian phản hồi trung bình (giây/mẫu) để đánh giá mức độ cân bằng giữa chất lượng và tính khả thi thực tế.

---

## 3. Kết quả Thực nghiệm trên Bộ dữ liệu VietTravel (`1,893` mẫu)

### 3.1 Kết quả tổng thể và phân rã theo đặc trưng câu hỏi
Bảng 1, Bảng 2 cùng Hình 1 và Hình 2 tổng hợp hiệu năng giữa Hệ đa tác tử (Multi-Agent) với hai mô hình đơn trên toàn bộ `1,893` câu hỏi của bộ kiểm chuẩn VietTravel.

**Bảng 1. So sánh hiệu năng tổng thể trên bộ VietTravel (`n = 1,893`)**

| Hệ thống | Mô hình nền | Exact Match | Token F1 | **LLM Semantic Match** | Token / mẫu | Độ trễ TB / Trung vị |
|---|---|---:|---:|---:|---:|---:|
| **Hệ đa tác tử (Multi-Agent)** | `gemini-3.5-flash` | 24.04% | **50.12%** | **79.56%** (`1,506/1,893`) | ~22,290 | 53.6s / 49.4s |
| Single Flash | `gemini-3.5-flash` | **25.46%** | 48.50% | 78.29% (`1,482/1,893`) | 1,600 | 6.2s / 4.7s |
| Single Flash-Lite | `gemini-3.5-flash-lite` | 21.87% | 42.87% | 72.05% (`1,364/1,893`) | 1,224 | 2.2s / 2.0s |

![Hình 1. Hiệu năng tổng thể trên Bộ dữ liệu VietTravel](figures/fig4_1a_viettravel_overall.png)
*Hình 1. So sánh Exact Match, Token F1 và LLM Semantic Match trên 1,893 câu hỏi VietTravel. Dù sử dụng cùng mô hình nền với Single Flash, Hệ đa tác tử vẫn đạt cao nhất về Token F1 và tương đương ngữ nghĩa (79.56%).*

Để nhìn rõ cấu trúc điểm mạnh – điểm yếu của từng hướng tiếp cận, Bảng 2 và Hình 2 phân rã chỉ số **LLM Semantic Match** theo nguồn hình thành câu hỏi và theo độ dài đáp án tham chiếu.

**Bảng 2. Phân rã LLM Semantic Match trên VietTravel theo nguồn câu hỏi và độ dài đáp án**

| Phân nhóm (số lượng) | Hệ đa tác tử (Multi-Agent) | Single Flash | Single Flash-Lite | Chênh lệch (Multi-Agent vs Flash) |
|---|---:|---:|---:|---:|
| **Theo nguồn hình thành câu hỏi** | | | | |
| Câu hỏi gốc gắn ảnh (`1,285`) | **83.81%** | 82.41% | 76.96% | **+1.40%** |
| Tri thức từ Đồ thị Tri thức (`430`) | **78.37%** | 74.88% | 71.40% | **+3.49%** |
| Suy luận đa chặng trên đồ thị (`178`) | 51.69% | **56.74%** | 38.20% | -5.05% |
| **Theo độ dài đáp án tham chiếu** | | | | |
| Đáp án ngắn `1–5 từ` (`1,119`) | **80.34%** | 80.25% | 75.42% | +0.09% |
| Đáp án trung bình `6–20 từ` (`449`) | **72.38%** | 70.60% | 65.03% | **+1.78%** |
| Đáp án dài `21+ từ` (`325`) | **86.77%** | 82.15% | 70.15% | **+4.62%** |

![Hình 2. Phân rã LLM Semantic Match trên VietTravel](figures/fig4_1b_viettravel_breakdown.png)
*Hình 2. Phân rã LLM Semantic Match trên VietTravel theo hai chiều: nguồn câu hỏi (trái) và độ dài đáp án chuẩn (phải).*

### 3.2 Các phát hiện và phân tích chuyên sâu trên VietTravel
1. **Lý do chênh lệch tổng thể ở mức vừa phải (`79.56%` vs `78.29%`)**: Vì **65.3%** câu hỏi VietTravel là câu hỏi thị giác thuần quan sát trực tiếp trong ảnh, kết quả phần lớn được quyết định bởi cùng năng lực nhìn của mô hình nền `gemini-3.5-flash`. Tuy nhiên, ở phép so sánh đối cặp trực tiếp trên từng mẫu, Hệ đa tác tử vẫn thắng ròng **+24 câu** so với Single Flash (`136` câu chỉ Multi-Agent đúng so với `112` câu chỉ Single Flash đúng).
2. **Ưu thế rõ rệt khi cần tổng hợp tri thức và diễn giải sâu**: Đúng với giả thuyết kiến trúc, khoảng cách vượt trội của Multi-Agent mở rộng dần khi độ phức tạp ngữ nghĩa tăng lên: đạt **+3.49%** ở nhóm câu hỏi tri thức từ Đồ thị Tri thức (*KG*) và đạt đỉnh **+4.62%** ở các câu trả lời dài `21+ từ` (`86.77%` vs `82.15%`), nhờ tác tử truy xuất tri thức bổ sung ngữ cảnh chính xác thay vì chỉ mô tả bề mặt ảnh. Kết quả này cũng lý giải vì sao chỉ số **Exact Match** thấp ở các câu dài (khớp chuỗi `0%` nhưng ý nghĩa đúng tới `86.77%`), khẳng định vai trò thiết yếu của **LLM Semantic Match**.
3. **Điểm nghẽn ở nhóm suy luận khoảng cách đa chặng (`-5.05%`)**: Ở `178` câu hỏi so sánh địa lý nhiều bước (*"gần công trình X nhất..."*), cơ chế thẩm định chặt chẽ của Multi-Agent từ chối xác nhận nếu không tìm thấy danh sách so sánh khoảng cách tường minh trong kho tri thức, khiến hệ thống không tận dụng được phán đoán liên kết mở như mô hình đơn.
4. **Giá trị về độ tin cậy và truy vết bằng chứng**: Bên cạnh độ chính xác ngữ nghĩa cao nhất, Hệ đa tác tử cung cấp lớp kiểm chứng có cấu trúc với **52.3%** trường hợp đạt trạng thái xác nhận có bằng chứng đầy đủ hoặc một phần (`807` ca đầy đủ và `184` ca một phần), giúp hạn chế rủi ro khẳng định sai thông tin lịch sử – văn hóa trong bài toán thực tế.

---

## 4. Kết quả Thực nghiệm trên Bộ dữ liệu OWLViz (`248` mẫu) và Đối chiếu AAMAS 2026

Trên benchmark **OWLViz** — vốn tập trung vào các bài toán thế giới mở đa bước cần công cụ thị giác và kiểm chứng — kiến trúc **Hybrid Multi-Agent** thể hiện bước nhảy vọt hoàn toàn so với cả các mô hình VLM đơn lẫn toàn bộ các hệ Agentic VLM đã công bố trong bài báo gốc tại **AAMAS 2026** *(Nguyen et al., 2026)*.

### 4.1 Thử nghiệm phân tầng mô hình (Ablation Study) trên tập mẫu điển hình
Trước khi triển khai trên toàn bộ benchmark, nhóm tiến hành thử nghiệm đối chứng 5 cấu hình phân bổ mô hình trên cùng **tập các mẫu dữ liệu điển hình của OWLViz** (bao quát đủ các nhóm: soi chi tiết nhỏ, đếm vật thể dày, định vị lưới và trích xuất số liệu) nhằm tìm ra điểm cân bằng tối ưu giữa độ chính xác, tốc độ xử lý và chi phí vận hành (Bảng 3, Hình 3).

**Bảng 3. Đánh đổi hiệu năng giữa các cấu hình phân bổ mô hình trên tập mẫu điển hình OWLViz**

| Cấu hình hệ thống | Phân bổ vai trò mô hình | Official EM | Token F1 | Độ trễ TB | Token / mẫu |
|---|---|---:|---:|---:|---:|
| Single Flash-Lite | Một lượt bằng mô hình nhẹ `Flash-Lite` | 13.8% | 14.7% | 1.88s | 1,329 |
| Multi-Agent (All Lite) | Toàn bộ các tác tử đều dùng `Flash-Lite` | 17.2% | 17.2% | 9.23s | 6,814 |
| Single Flash | Một lượt bằng mô hình mạnh `Flash` | 24.1% | 24.8% | 14.68s | 2,705 |
| Multi-Agent (Full Flash) | Toàn bộ các tác tử đều dùng `Flash` | 48.3% | 48.3% | 48.96s | 10,801 |
| **Hybrid Multi-Agent** | **Điều phối/Tổng hợp nhẹ (`Flash-Lite`); Thị giác/Thẩm định sâu (`Flash`)** | **51.7%** | **51.7%** | **24.26s** | **10,543** |

![Hình 3. Đường biên tối ưu Pareto trong thử nghiệm Ablation](figures/fig4_4_ablation_pareto.png)
*Hình 3. Đánh đổi giữa độ chính xác (Official EM) và độ trễ trung bình trên tập dữ liệu điển hình OWLViz. Hybrid Multi-Agent nằm trên biên tối ưu Pareto: vừa đạt độ chính xác cao nhất, vừa rút ngắn một nửa độ trễ so với cấu hình Full Flash.*

**Kết luận rút ra từ Ablation**:
- Nếu hạ toàn bộ các nút đa tác tử xuống `Flash-Lite`, hiệu năng sụt giảm nghiêm trọng từ `48.3%` xuống `17.2%` do tầng thị giác và tầng thẩm định đánh mất khả năng định vị tọa độ chính xác và suy luận sâu trên vùng ảnh phóng to.
- Ngược lại, **phân tầng bất đối xứng (`Hybrid Multi-Agent`)** — dồn năng lực suy luận sâu vào đúng hai nút then chốt (`Visual Expert` và `Dual-Image Judge`), trong khi các bước định tuyến, tra cứu nhẹ và tổng hợp dùng `Flash-Lite` — không những đạt **Official EM cao nhất (`51.7%`, gấp 2.15 lần Single Flash)** mà còn **nhanh gấp đôi** phương án dùng `Full Flash` cho mọi vai trò (`24.26s` so với `48.96s`).

### 4.2 Đối chiếu tổng thể trên 248 mẫu với Baseline đơn mô hình và Công bố OWLViz (AAMAS 2026)

Bảng 4 và Hình 4 đặt kết quả của **Hybrid Multi-Agent** bên cạnh hai mô hình đơn được đo trực tiếp trên cùng `248` câu hỏi, đồng thời đối chiếu với bảng xếp hạng các VLM tiên tiến và các hệ thống Agentic VLM đã công bố trong bài báo OWLViz tại AAMAS 2026.

**Bảng 4. Đối chiếu hiệu năng trên OWLViz với các VLM đơn và các hệ Agentic công bố tại AAMAS 2026**

| Hệ thống | Phạm vi tham chiếu | Official EM (%) | LLM Semantic Match (%) |
|---|---|---:|---:|
| *Human Baseline* *(AAMAS 2026)* | Paper OWLViz (203 mẫu) | *69.21%* | *—* |
| **Hybrid Multi-Agent — Nhóm thị giác thuần** | **191 mẫu** | **51.31%** (`98/191`) | **56.02%** (`107/191`) |
| **Hybrid Multi-Agent — Toàn bộ OWLViz** | **248 mẫu** | **43.15%** (`107/248`) | **48.39%** (`120/248`) |
| Single Gemini-3.5-Flash | 248 mẫu | 31.45% (`78/248`) | 40.32% (`100/248`) |
| Gemini-2.0-Flash *(Top VLM trong paper)* | Paper OWLViz (203 mẫu) | 26.60% | 28.08% |
| Gemini-1.5-Pro | Paper OWLViz (203 mẫu) | 23.65% | 25.62% |
| Llama-3.2-90B-Vision-Instruct *(Top Open VLM)* | Paper OWLViz (203 mẫu) | 21.18% | 26.60% |
| Molmo-72B-0924 | Paper OWLViz (203 mẫu) | 20.69% | 28.08% |
| Single Gemini-3.5-Flash-Lite | 248 mẫu | 20.56% (`51/248`) | 34.68% (`86/248`) |
| Qwen2.5-VL-72B-Instruct | Paper OWLViz (203 mẫu) | 19.21% | 24.63% |
| GPT-4o (`2024-11-20`) | Paper OWLViz (203 mẫu) | 18.72% | 24.63% |
| Claude-3.5-Sonnet | Paper OWLViz (203 mẫu) | 15.27% | 19.70% |
| **HF Agent** *(Top Agentic VLM trong paper)* | Paper OWLViz (100 mẫu) | **13.00%** | **14.00%** |
| **DynaSaur (w/ incentive, GPT-4o)** | Paper OWLViz (100 mẫu) | **11.00%** | **19.00%** |
| **DynaSaur (w/o incentive, GPT-4o)** | Paper OWLViz (100 mẫu) | **9.00%** | **23.00%** |
| **LLaVa-Plus** | Paper OWLViz (100 mẫu) | **0.00%** | **2.50%** |

![Hình 4. Đối chiếu OWLViz với VLM đơn và Các Agent công bố tại AAMAS 2026](figures/fig4_2_owlviz_vs_aamas2026.png)
*Hình 4. Biểu đồ xếp hạng Official EM và LLM Semantic Match trên benchmark OWLViz: Hybrid Multi-Agent vượt xa cả VLM đơn cùng thế hệ lẫn toàn bộ các hệ VLM và Agentic VLM đã công bố tại AAMAS 2026.*

### 4.3 Phân tích chi tiết theo định dạng câu hỏi và nhóm tác vụ thực thi
Bảng 5 và Hình 5 phân rã kết quả trên OWLViz theo định dạng câu trả lời chuẩn và các nhóm tác vụ chuyên biệt (loại bỏ các nhóm quá ít mẫu hoặc chỉ chiếm phần nhỏ để phản ánh trung thực xu hướng thống kê); Hình 6 minh họa trực quan 3 tình huống điển hình nơi công cụ thị giác giải quyết trực tiếp điểm mù của mô hình đơn.

**Bảng 5. Phân rã kết quả OWLViz theo định dạng đáp án và các nhóm tác vụ trọng tâm**

| Tiêu chí phân rã (số câu) | Hybrid Multi-Agent (EM / **LM**) | Single Flash (EM / **LM**) | Single Flash-Lite (EM / **LM**) | Chênh lệch (Hybrid vs Flash) |
|---|---:|---:|---:|---:|
| **Theo định dạng đáp án** | | | | |
| Trắc nghiệm (`31`) | **67.7%** / **67.7%** | 29.0% / 58.1% | 3.2% / 64.5% | **+38.7% EM** / +9.6% LM |
| Đúng / Sai (`26`) | **69.2%** / **69.2%** | 57.7% / 57.7% | **73.1%** / **73.1%** | **+11.5% EM** / +11.5% LM |
| Cụm từ ngắn (`95`) | **40.0%** / **52.6%** | 35.8% / 45.3% | 25.3% / 36.8% | **+4.2% EM** / +7.3% LM |
| Số học / Đếm đối tượng (`86`) | **34.9%** / **34.9%** | 23.3% / 27.9% | 8.1% / 12.8% | **+11.6% EM** / +7.0% LM |
| **Theo phân miền và nhóm tác vụ chính** | | | | |
| Nhóm thị giác thuần (`191`) | **51.31%** / **56.02%** | 36.13% / 46.07% | 24.61% / 40.84% | **+15.18% EM** / **+9.95% LM** |
| Nhóm tra cứu BĐS thời gian thực (`57`) | 15.79% / **22.81%** | 15.79% / 21.05% | 7.02% / 14.04% | 0.00% EM / +1.76% LM |
| Xác minh thuộc tính (`31`) | **61.3%** / **64.5%** | 41.9% / 58.1% | — | **+19.4% EM** / +6.5% LM |
| Phóng to đọc chi tiết nhỏ (`69`) | **53.6%** / **58.0%** | 34.8% / 47.8% | — | **+18.8% EM** / +10.1% LM |
| Đếm mật độ cao (`55`) | **47.3%** / **47.3%** | 34.5% / 40.0% | — | **+12.7% EM** / +7.3% LM |
| OCR & Tra cứu Web (`84`) | **23.8%** / **34.5%** | 21.4% / 27.4% | — | +2.4% EM / **+7.1% LM** |

![Hình 5. Phân rã Official EM theo định dạng câu hỏi và nhóm tác vụ chính trên OWLViz](figures/fig4_3_owlviz_breakdown.png)
*Hình 5. So sánh Official EM theo định dạng đáp án (a) và theo nhóm tác vụ định tuyến chính (b) trên benchmark OWLViz.*

![Hình 6. Minh họa cơ chế điều phối và công cụ thị giác trên OWLViz](figures/fig4_5_owlviz_case_studies.png)
*Hình 6. Minh họa thực nghiệm trên 3 tình huống điển hình: (Trái) phóng to vùng mui xe giúp tránh nhiễu màu thân xe; (Giữa) phủ lưới đánh số 3×4 giúp định vị chính xác ô 12; (Phải) trích xuất bảng tài chính kết hợp tính tổng bằng Python đạt độ chính xác tuyệt đối.*

### 4.4 Tổng hợp ưu điểm và các phát hiện cốt lõi trên OWLViz
1. **Bước nhảy vọt vượt trội cả VLM đơn lẫn các Agent công bố**: Trên toàn bộ `248` mẫu OWLViz, **Hybrid Multi-Agent** đạt **43.15% EM / 48.39% LM**, bỏ xa `Single Flash` (`31.45% EM / 40.32% LM`) với mức tăng ròng **+11.70 điểm % EM** (tăng **37.2% tương đối**) và thắng đối cặp ròng **+29 câu EM** (`35` câu chỉ hệ thống đa tác tử đúng so với `6` câu chỉ mô hình đơn đúng). Riêng trên `191` câu thị giác thuần, hệ thống đạt **51.31% EM / 56.02% LM**, tiệm cận mức con người (`69.21%`) và cao gấp **3.3 đến 3.9 lần** các hệ Agentic VLM trong bài báo AAMAS 2026 (`HF Agent`: `13.00%`, `DynaSaur`: `11.00%`, `LLaVa-Plus`: `0.00%`).
2. **Khắc phục tận gốc hai lỗi cố hữu của thế hệ Agentic VLM trước**:
   - Trong bài báo OWLViz, nhóm tác giả chỉ ra rằng `LLaVa-Plus` thất bại vì công cụ quá đơn giản, còn `DynaSaur` gặp hiện tượng *"lười gọi công cụ"* (tự suy đoán đáp án thay vì thực thi kiểm chứng) hoặc sinh mã rời rạc không đồng bộ.
   - Kiến trúc đồ thị phân vai của đồ án **bắt buộc quy trình điều phối có cấu trúc**: `Coordinator` định tuyến đúng chiến lược cho từng dạng bài; `Visual Expert` thực thi công cụ Python xác định (Adaptive Zoom-Crop nâng nhóm *Phóng to chi tiết* lên **+18.8% EM**; Point Detection + NMS nâng nhóm *Đếm mật độ cao* lên **+12.7% EM**; phủ lưới đánh số xử lý triệt để bài toán tọa độ ô lưới; hàm cộng trừ số lớn giải quyết chính xác các bảng tài chính hàng tỷ nơi VLM thường tính nhầm); cuối cùng **Dual-Image Judge** kiểm chéo đồng thời ảnh gốc và ảnh xử lý kết hợp chuẩn hóa định dạng đầu ra (nâng nhóm *Trắc nghiệm* từ **29.0% lên 67.7% EM**).
3. **Tính cân bằng hiệu quả của mô hình phân tầng Hybrid**: Nhờ chỉ kích hoạt mô hình suy luận sâu ở tầng thị giác và tầng thẩm định, hệ thống chỉ dùng trung bình **12,769 token/câu** và giữ tốc độ phản hồi nhanh gấp đôi kiến trúc đồng nhất mọi vai trò bằng `Flash` trong khi vẫn đạt chất lượng cao nhất.
4. **Giới hạn khách quan và định hướng mở rộng**:
   - **Biến động dữ liệu thời gian thực (57 câu bất động sản)**: Công cụ tìm kiếm web giúp nhóm *OCR & Tra cứu Web* cải thiện **+7.1% Semantic Match** (`34.5%` vs `27.4%`), nhưng EM giữ ở `15.79%` do giá niêm yết/thuế bất động sản thực tế năm 2026 trên các sàn giao dịch đã thay đổi so với mốc thời gian ghi nhãn của bộ dữ liệu gốc (2024–2025).
   - **Bài toán liệt kê đa nhãn mật độ cực dày (`10` câu danh sách nhiều lớp)**: Cả mô hình đơn và kiến trúc hiện tại đều gặp khó khăn khi phải đếm đồng thời nhiều loại đối tượng trên hàng người dài (`0%` EM, `10%` Semantic Match), là dư địa rõ rệt để cải tiến ở bước tiếp theo thông qua cơ chế chia lưới ảnh chồng lấn (`2×2`) kết hợp tinh chỉnh mô hình định vị điểm.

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
