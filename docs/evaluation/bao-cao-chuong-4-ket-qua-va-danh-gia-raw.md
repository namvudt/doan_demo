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
   - **Bản chất & cấu trúc**: Là benchmark *Open-World Visual Question Answering* (Nguyen et al., AAMAS 2026) [1], được thiết kế có chủ đích để phơi bày các "điểm mù" của VLM hiện đại trong thế giới mở: đọc chữ/chi tiết siêu nhỏ ẩn trong ảnh rộng phân giải cao, đếm mật độ hàng chục vật thể sát nhau dễ đếm nhầm, suy luận vị trí theo ô lưới hoặc thứ tự hàng, trích xuất bảng biểu và cộng trừ chính xác số lớn, phát hiện sai khác/chỉnh sửa ảnh, và kết hợp OCR với tra cứu thông tin web động. Bộ dữ liệu được phân thành 3 mức độ khó (Level 1–3) dựa trên số kỹ năng và công cụ cần phối hợp, bao gồm cả các tình huống hình ảnh suy giảm chất lượng lẫn các câu hỏi đòi hỏi tra cứu tri thức bên ngoài từ dấu hiệu thị giác tối thiểu.
   - **Ý nghĩa đánh giá**: Trong bài báo gốc tại AAMAS 2026 [1], ngay cả những VLM thương mại mạnh nhất (cao nhất `Gemini-2.5-Pro` đạt `21.51%` EM / `27.09%` LM), các Tool-Calling Agent (`HF Agent`: `18.32%` EM, `DynaSaur` [4]: `16.23%` EM, `ViperGPT` [5]: `7.56%` EM, `LLaVa-Plus` [3]: `0.00%` EM) lẫn các GUI Agent (`ShowUI`, `UI-TARS`: `0.00%` EM) đều còn khoảng cách rất xa so với con người (`69.21%`) vì thiếu khả năng tự kiểm chứng chi tiết nhỏ và dễ tự suy đoán thay vì dùng công cụ. Vì vậy, OWLViz là thước đo trực diện nhất để chứng minh giá trị cốt lõi của cơ chế **điều phối công cụ chuyên biệt và kiểm chéo hai ảnh** trong kiến trúc đề xuất.

### 2.2 Định nghĩa và ý nghĩa các thước đo đánh giá
Để phản ánh trung thực cả độ chính xác bề mặt lẫn ngữ nghĩa và hiệu quả vận hành, hệ thống được đánh giá qua 5 chỉ số chính:
- **Exact Match (EM)**: Tỷ lệ phần trăm câu trả lời trùng khớp hoàn toàn với đáp án chuẩn sau khi chuẩn hóa chữ hoa/thường, khoảng trắng và dấu câu. *Ý nghĩa*: Rất chặt chẽ và công bằng với câu trả lời ngắn, con số, trắc nghiệm hoặc Đúng/Sai; tuy nhiên với câu văn dài nhiều từ, EM có thể chấm sai ngay cả khi ý nghĩa hoàn toàn chính xác.
- **Token F1**: Chỉ số trung bình điều hòa (F1) dựa trên mức độ trùng lặp từ giữa câu trả lời của hệ thống và đáp án chuẩn. *Ý nghĩa*: Bổ sung cho EM ở các câu trả lời mô tả dài, phản ánh câu trả lời có chứa đúng và đủ các từ khóa cốt lõi hay không.
- **LLM Semantic Match (LM)**: Tỷ lệ câu trả lời được mô hình giám khảo chấm là **tương đương hoàn toàn về mặt ngữ nghĩa** với đáp án chuẩn theo phương pháp *LLM-as-a-Judge* (Zheng et al., 2023) [2]. *Ý nghĩa*: Khắc phục nhược điểm khắt khe hình thức của EM, đánh giá công bằng khi hai câu diễn đạt khác nhau nhưng cùng một nội dung đúng (ví dụ: `"white"` và `"The roof is white"`, hay `"Núi"` và `"Đó là Núi Sam, thuộc loại hình núi"`).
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

### 4.2 Đối chiếu tổng thể trên OWLViz với Baseline đơn mô hình và Công bố AAMAS 2026

Bảng 4 và Hình 4 đặt kết quả của **Hybrid Multi-Agent** và hai mô hình đơn thực nghiệm trên `248` câu hỏi OWLViz bên cạnh bảng xếp hạng đầy đủ các VLM thương mại, VLM nguồn mở, Tool-Calling Agents và GUI Agents được công bố chính thức trong bài báo OWLViz tại AAMAS 2026 [1].

**Bảng 4. Đối chiếu hiệu năng trên OWLViz (`248` câu hỏi) với các VLM đơn, Tool-Calling Agents và GUI Agents công bố tại AAMAS 2026 [1]**

| Hệ thống | Nhóm kiến trúc | Official EM (%) | LLM Semantic Match (%) |
|---|---|---:|---:|
| *Human Baseline* | Đánh giá con người | *69.21%* | *—* |
| **Hybrid Multi-Agent** | **Hệ đa tác tử đề xuất** | **43.15%** (`107/248`) | **48.39%** (`120/248`) |
| Single Gemini-3.5-Flash | VLM đơn đối chứng | 31.45% (`78/248`) | 40.32% (`100/248`) |
| Single Gemini-3.5-Flash-Lite | VLM đơn nhẹ đối chứng | 20.56% (`51/248`) | 34.68% (`86/248`) |
| Gemini-2.5-Pro *(Top Proprietary VLM)* | VLM thương mại | 21.51% | 27.09% |
| Gemini-2.0-Flash | VLM thương mại | 21.51% | 24.30% |
| Gemini-1.5-Pro | VLM thương mại | 19.52% | 21.91% |
| GPT-4o (`2024-11-20`) | VLM thương mại | 16.33% | 19.52% |
| Gemini-2.5-Flash | VLM thương mại | 15.54% | 25.50% |
| GPT-4V | VLM thương mại | 14.34% | 20.00% |
| Claude-3.5-Sonnet | VLM thương mại | 11.55% | 19.92% |
| Llama-3.2-90B-Vision-Instruct *(Top Open)* [6] | VLM nguồn mở lớn | 20.72% | 24.70% |
| Qwen2.5-VL-72B-Instruct | VLM nguồn mở lớn | 20.32% | 26.29% |
| Qwen2-VL-72B-Instruct | VLM nguồn mở lớn | 19.92% | 25.90% |
| InternVL3-38B | VLM nguồn mở lớn | 16.73% | 23.11% |
| Molmo-72B-0924 [7] | VLM nguồn mở lớn | 15.94% | 22.71% |
| LLaVa-v1.5-7B *(Top Small Open)* | VLM nguồn mở nhỏ | 18.33% | 19.92% |
| **HF Agent** *(GPT-4o — Top Agent EM)* | Tool-Calling Agent | **18.32%** | **24.08%** |
| **DynaSaur** *(GPT-4o — Top Agent LM)* [4] | Tool-Calling Agent | **16.23%** | **26.67%** |
| GPT4Tools *(Vicuna-7B)* | Tool-Calling Agent | 11.15% | 14.34% |
| HYDRA *(GPT-4o)* | Tool-Calling Agent | 10.75% | 12.35% |
| ViperGPT *(GPT-4o)* [5] | Tool-Calling Agent | 7.56% | 12.35% |
| LLaVa-Plus *(GPT-4o)* [3] | Tool-Calling Agent | 0.00% | 2.50% |
| ShowUI *(GPT-4o + ShowUI-2B)* | GUI Agent | 0.00% | 12.80% |
| UI-TARS *(GPT-4o + UI-TARS-2B)* | GUI Agent | 0.00% | 12.31% |

![Hình 4. Đối chiếu OWLViz với VLM đơn và Các Agent công bố tại AAMAS 2026](figures/fig4_2_owlviz_vs_aamas2026.png)
*Hình 4. Biểu đồ xếp hạng Official EM và LLM Semantic Match trên benchmark OWLViz: Hybrid Multi-Agent vượt xa cả VLM đơn cùng thế hệ lẫn toàn bộ các hệ VLM và Agentic VLM đã công bố tại AAMAS 2026.*

### 4.3 Phân tích chi tiết theo định dạng câu hỏi và nhóm tác vụ thực thi
Bảng 5 và Hình 5 phân rã kết quả trên OWLViz theo định dạng câu trả lời chuẩn và các nhóm tác vụ chuyên biệt (loại bỏ các nhóm quá ít mẫu hoặc chỉ chiếm phần nhỏ để phản ánh trung thực xu hướng thống kê); Hình 6 minh họa trực quan 3 tình huống điển hình nơi công cụ thị giác giải quyết trực tiếp điểm mù của mô hình đơn.

**Bảng 5. Phân rã kết quả OWLViz theo định dạng đáp án và các nhóm tác vụ trọng tâm**

| Tiêu chí phân rã (số câu) | Hybrid Multi-Agent (EM / **LM**) | Single Flash (EM / **LM**) | Single Flash-Lite (EM / **LM**) | Chênh lệch (EM / **LM**) |
|---|---:|---:|---:|---:|
| **Theo định dạng đáp án** | | | | |
| Trắc nghiệm (`31`) | **67.7%** / **67.7%** | 29.0% / 58.1% | 3.2% / 64.5% | **+38.7%** / +9.6% |
| Đúng / Sai (`26`) | **69.2%** / **69.2%** | 57.7% / 57.7% | **73.1%** / **73.1%** | **+11.5%** / +11.5% |
| Cụm từ ngắn (`95`) | **40.0%** / **52.6%** | 35.8% / 45.3% | 25.3% / 36.8% | **+4.2%** / +7.3% |
| Số học / Đếm đối tượng (`86`) | **34.9%** / **34.9%** | 23.3% / 27.9% | 8.1% / 12.8% | **+11.6%** / +7.0% |
| **Theo nhóm tác vụ định tuyến chính** | | | | |
| Xác minh thuộc tính (`31`) | **61.3%** / **64.5%** | 41.9% / 58.1% | — | **+19.4%** / +6.5% |
| Phóng to đọc chi tiết nhỏ (`69`) | **53.6%** / **58.0%** | 34.8% / 47.8% | — | **+18.8%** / +10.1% |
| Đếm mật độ cao (`55`) | **47.3%** / **47.3%** | 34.5% / 40.0% | — | **+12.7%** / +7.3% |
| OCR & Tra cứu Web (`84`) | **23.8%** / **34.5%** | 21.4% / 27.4% | — | +2.4% / **+7.1%** |

![Hình 5. Phân rã Official EM theo định dạng câu hỏi và nhóm tác vụ chính trên OWLViz](figures/fig4_3_owlviz_breakdown.png)
*Hình 5. So sánh Official EM theo định dạng đáp án (a) và theo nhóm tác vụ định tuyến chính (b) trên benchmark OWLViz.*

![Hình 6. Minh họa cơ chế điều phối và công cụ thị giác trên OWLViz](figures/fig4_5_owlviz_case_studies.png)
*Hình 6. Minh họa thực nghiệm trên 3 tình huống điển hình: (Trái) phóng to vùng mui xe giúp tránh nhiễu màu thân xe — cả hai mô hình đơn đều trả lời "red"; (Giữa) cửa sổ kính đã chia sẵn 12 ô (6 cột × 2 hàng) và bìa sách có hình xe đạp nằm ở ô 12 (góc dưới phải) — các mô hình đơn tự chia cả bức ảnh thành lưới 3×4 nên trả lời ô 8 (Flash) và ô 10 (Flash-Lite); (Phải) trích xuất 14 giá trị trong khung đỏ và tính tổng bằng Python — Single Flash không đưa ra được tổng vì câu trả lời bị cắt cụt, Single Flash-Lite viết mã nhưng tự nhẩm ra 4,017,860,636 (lệch 298,817,020).*

### 4.4 Tổng hợp ưu điểm và các phát hiện cốt lõi trên OWLViz
1. **Bước nhảy vọt vượt trội cả VLM đơn lẫn các Agent công bố**: Trên OWLViz (`248` câu), **Hybrid Multi-Agent** đạt **43.15% EM / 48.39% LM**, bỏ xa `Single Flash` (`31.45% EM / 40.32% LM`) với mức tăng ròng **+11.70 điểm % EM** (tăng **37.2% tương đối**) và thắng đối cặp ròng **+29 câu EM** (`35` câu chỉ hệ thống đa tác tử đúng so với `6` câu chỉ mô hình đơn đúng). So với bảng xếp hạng công bố chính thức tại **AAMAS 2026**, hệ thống đề xuất đạt hiệu năng **gấp 2.01 lần** VLM mạnh nhất trong bài báo (`Gemini-2.5-Pro`: `21.51% EM / 27.09% LM`, `Gemini-2.0-Flash`: `21.51% EM`), **gấp 2.36 đến 2.66 lần** các hệ Tool-Calling Agent hàng đầu (`HF Agent`: `18.32% EM`, `DynaSaur`: `16.23% EM`), đồng thời vượt xa các VLM nguồn mở lớn (`Llama-3.2-90B`: `20.72% EM`, `Qwen2.5-VL-72B`: `20.32% EM`) và các GUI Agent (`ShowUI`, `UI-TARS`: `0.00% EM`).
2. **Khắc phục tận gốc hai lỗi cố hữu của thế hệ Agentic VLM trước**:
   - Trong bài báo OWLViz [1], nhóm tác giả chỉ ra rằng `LLaVa-Plus` (`0.00% EM`) và `ViperGPT` (`7.56% EM`) kém hiệu quả khi tổng quát hóa sang tác vụ mở, các GUI Agent (`ShowUI`, `UI-TARS`: `0.00% EM`) hầu như không tương tác đủ sâu với giao diện, còn `DynaSaur` (`16.23% EM`, thậm chí chỉ `9–11% EM` trong thử nghiệm đối chứng động lực gọi công cụ trên 100 mẫu) gặp hiện tượng *"lười gọi công cụ"* (tự sinh comment suy đoán đáp án thay vì thực thi kiểm chứng).
   - Kiến trúc đồ thị phân vai của đồ án **bắt buộc quy trình điều phối có cấu trúc**: `Coordinator` định tuyến đúng chiến lược cho từng dạng bài; `Visual Expert` thực thi công cụ Python xác định (Adaptive Zoom-Crop nâng nhóm *Phóng to chi tiết* lên **+18.8% EM**; Point Detection + NMS nâng nhóm *Đếm mật độ cao* lên **+12.7% EM**; với câu hỏi định vị theo ô, hệ thống đánh số thứ tự theo đúng cấu trúc ô có sẵn trong ảnh (ví dụ 12 ô kính của cửa sổ) thay vì áp một lưới cố định lên toàn bộ ảnh như các mô hình đơn; hàm cộng trừ số lớn giải quyết chính xác các bảng tài chính hàng tỷ nơi VLM thường tính nhầm); cuối cùng **Dual-Image Judge** kiểm chéo đồng thời ảnh gốc và ảnh xử lý kết hợp chuẩn hóa định dạng đầu ra (nâng nhóm *Trắc nghiệm* từ **29.0% lên 67.7% EM**).
3. **Tính cân bằng hiệu quả của mô hình phân tầng Hybrid**: Nhờ chỉ kích hoạt mô hình suy luận sâu ở tầng thị giác và tầng thẩm định, hệ thống chỉ dùng trung bình **12,769 token/câu** và giữ tốc độ phản hồi nhanh gấp đôi kiến trúc đồng nhất mọi vai trò bằng `Flash` trong khi vẫn đạt chất lượng cao nhất.
4. **Giới hạn khách quan và định hướng mở rộng**:
   - **Biến động dữ liệu thời gian thực (nhóm bất động sản / tra cứu web)**: Công cụ tìm kiếm web giúp nhóm *OCR & Tra cứu Web* cải thiện **+7.1% Semantic Match** (`34.5%` vs `27.4%`), nhưng một bộ phận câu hỏi gắn với giá niêm yết/thuế bất động sản thực tế năm 2026 trên các sàn giao dịch đã biến động so với mốc thời gian ghi nhãn của bộ dữ liệu gốc, tạo ra giới hạn khách quan cho chỉ số EM.
   - **Bài toán liệt kê đa nhãn mật độ cực dày (`10` câu danh sách nhiều lớp)**: Cả mô hình đơn và kiến trúc hiện tại đều gặp khó khăn khi phải đếm đồng thời nhiều loại đối tượng trên hàng người dài (`0%` EM, `10%` Semantic Match), là dư địa rõ rệt để cải tiến ở bước tiếp theo thông qua cơ chế chia lưới ảnh chồng lấn (`2×2`) kết hợp tinh chỉnh mô hình định vị điểm.

---

## Tài liệu tham khảo (References)

1. Nguyen, T., Nguyen, D., Nguyen, H., Luong, T., Dernoncourt, F., Hoang, L. D., & Lai, V. D. (2026). *OWLViz: An Open-World Benchmark for Visual Question Answering*. In Proceedings of the 25th International Conference on Autonomous Agents and Multiagent Systems (AAMAS 2026), Paphos, Cyprus.
2. Zheng, L., Chiang, W. L., Sheng, Y., Zhuang, S., Wu, Z., Zhuang, Y., ... & Stoica, I. (2023). *Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena*. NeurIPS 2023, pp. 46595–46623.
3. Liu, S., Cheng, H., Liu, H., Zhang, H., Li, F., Ren, T., ... & Zhang, L. (2025). *LLaVA-Plus: Learning to Use Tools for Creating Multimodal Agents*. ECCV 2025, pp. 126–142.
4. Nguyen, D., Lai, V. D., Yoon, S., Rossi, R. A., Zhao, H., Zhang, R., ... & Bui, T. (2024). *DynaSaur: Large Language Agents Beyond Predefined Actions*. arXiv:2411.01747.
5. Surís, D., Menon, S., & Vondrick, C. (2023). *ViperGPT: Visual Inference via Python Execution for Reasoning*. ICCV 2023, pp. 11888–11898.
6. Dubey, A., Jauhri, A., Pandey, A., Kadian, A., Al-Dahle, A., Letman, A., ... & Ganapathy, R. (2024). *The Llama 3 Herd of Models*. arXiv:2407.21783.
7. Deitke, M., Clark, C., Lee, S., Tripathi, R., Yang, Y., Park, J. S., ... & Farhadi, A. (2024). *Molmo and PixMo: Open Weights and Open Data for State-of-the-Art Multimodal Models*. arXiv:2409.17146.

---

## Phụ lục. Diễn biến Thực thi Chi tiết 3 Ví dụ Minh họa trên OWLViz

Phần phụ lục này trình bày lại theo ngôn ngữ tự nhiên từng bước suy luận, gọi công cụ và kiểm chứng của kiến trúc **Hybrid Multi-Agent** từ nhật ký chạy thực tế trên 3 ví dụ minh họa ở **Hình 6**, kèm đối chiếu trực tiếp với hai mô hình đơn (`Single Flash` và `Single Flash-Lite`) trên cùng mẫu dữ liệu.

### Ví dụ 1. Nhận diện màu chi tiết nhỏ bị nhiễu bối cảnh (*Màu đỉnh mui xe buýt*)

- **Câu hỏi đầu vào**: *"What is the color of the top of the bus's roof? Provide a one-word answer."* (Màu phía trên cùng của mui xe buýt là gì?)
- **Đáp án chuẩn**: `white` (trắng) | **Kết quả cuối của hệ thống**: `white` *(Đúng — tổng thời gian 24,91 giây; 10.031 token qua 5 lượt gọi)*
- **Diễn biến từng bước**:
  - **Bước 1 — Điều phối (`Coordinator`, Flash-Lite, 1.929 token)**: Xác định trọng tâm câu hỏi là thuộc tính trực quan tại vùng `"the bus's roof"`, chọn chiến lược **xác minh thuộc tính** (`attribute_verify`) và không cần kích hoạt tìm kiếm web.
  - **Bước 2 — Quan sát lượt 1 (`Visual Expert`, Flash — suy nghĩ sâu, 2.072 token, 4,03 giây)**: Khi nhìn toàn cảnh bức ảnh giao thông lớn, xe buýt nằm ở rất xa trên cầu vượt nên mô hình bị nhiễu bởi dải màu đỏ ở thân xe và đưa ra **dự đoán sơ bộ sai là `red`** (mô tả nhầm thành *"xe thân trắng có nóc đỏ"*). Tuy nhiên, tác tử vẫn khoanh được tọa độ vùng xe buýt với diện tích chỉ chiếm khoảng **0,14%** khung hình gốc.
  - **Bước 3 — Cắt phóng đại bằng Python & Tự kiểm chứng lượt 2 (`Visual Expert`, 2.875 token, 3,69 giây)**: Do vùng quan tâm nhỏ dưới ngưỡng 25% diện tích ảnh, công cụ Python tự động cắt đúng vùng xe buýt ở độ phân giải gốc và phóng đại thành **Ảnh 2**. Khi quan sát đồng thời ảnh toàn cảnh và ảnh phóng to, chuyên gia thị giác tự phát hiện nhầm lẫn trước đó, ghi nhận *"phần thân dưới có băng quảng cáo màu đỏ, nhưng đỉnh mui xe phía trên là màu trắng có sọc xanh"* và **tự sửa đáp án thành `white`**.
  - **Bước 4 — Tổng hợp (`Aggregator`, Flash-Lite, 289 token)**: Theo quy tắc ưu tiên câu trả lời đã qua kiểm chứng phóng đại thay vì dự đoán sơ bộ ban đầu, bộ tổng hợp chốt bản nháp là `white`.
  - **Bước 5 — Thẩm định cuối (`Dual-Image Judge`, Flash — suy nghĩ sâu, 2.866 token)**: Kiểm tra độc lập trên cả ảnh gốc lẫn ảnh phóng đại vùng mui xe, xác nhận không có ảo giác thông tin và phê duyệt đáp án cuối cùng `white`.
- **Đối chiếu mô hình đơn**: Cả `Single Flash` (11,1 giây; 2.239 token) và `Single Flash-Lite` (1,5 giây; 1.277 token) do chỉ nhìn một lượt trên toàn ảnh nên đều mắc đúng lỗi ở Bước 2 và cùng trả lời sai là `red`.

---

### Ví dụ 2. Định vị theo cấu trúc ô có sẵn (*Tìm ô cửa sổ kính chứa hình xe đạp*)

- **Câu hỏi đầu vào**: *"The glass window is partitioned into 12 sections, numbered from 1 to 12, arranged top to bottom and left to right. From which section numbers of the glass window do we see a bicycle in this photo? Provide a numeric answer."* (Cửa sổ kính được chia thành 12 phần đánh số 1–12 từ trên xuống dưới, từ trái sang phải. Ở ô số mấy thấy chiếc xe đạp?)
- **Đáp án chuẩn**: `12` | **Kết quả cuối của hệ thống**: `12` *(Đúng — tổng thời gian 48,11 giây; 17.267 token tính cả 1 lần tự động thử lại)*
- **Diễn biến từng bước**:
  - **Bước 1 — Điều phối (`Coordinator`, Flash-Lite, 1.925 token)**: Nhận diện đây là bài toán **định vị theo lưới/thứ tự** (`ordinal_grid`) với đối tượng cần tìm là `"bicycle"`. Tác tử gợi ý 3 hàng nhưng **không gán cứng số cột**.
  - **Bước 2 — Chuyển nhánh phân tích cấu trúc & Thử lại tự động (`Visual Expert`, Flash)**: Vì thiếu thông số số cột đầy đủ, hệ thống không áp một lưới nhân tạo cố định lên cả bức ảnh mà giao cho chuyên gia thị giác tự đọc cấu trúc ô thực tế trong khung cửa sổ kính. Ở lần gọi đầu tiên (4.096 token), quá trình suy luận hình học tiêu tốn 3.928 token suy nghĩ nên chạm trần đầu ra; gateway lập tức **tự động nâng giới hạn lên 8.192 token** và thực thi thành công ở lần thử thứ 2 (18,64 giây; 6.585 token).
  - **Bước 3 — Xác định ô theo đúng khung kính (`Visual Expert` + Python)**: Chuyên gia thị giác nhận ra **cửa sổ kính thực tế được chia thành 6 cột × 2 hàng (12 ô)** — hoàn toàn khác với việc chia cả bức ảnh (bao gồm cả biển hiệu phía trên và tường dưới) làm 12 phần. Từ đó xác định bức vẽ xe đạp trên bìa sách nằm tại **ô số 12 ở góc dưới bên phải**, đồng thời tạo ảnh đánh số kiểm chứng.
  - **Bước 4 — Tổng hợp (`Aggregator`, Flash-Lite, 295 token) & Thẩm định (`Judge`, Flash, 2.940 token)**: Tổng hợp ra giá trị `12`; thẩm định viên đối chiếu với ảnh đánh dấu thứ tự và dữ kiện điểm để phê duyệt kết quả `12`.
- **Đối chiếu mô hình đơn & Bài học rút ra**: Cả `Single Flash` (`"Section 8"`, 14,3 giây; 3.310 token) và `Single Flash-Lite` (`"10"`, 4,3 giây; 1.691 token) đều tự chia cả bức ảnh thành lưới 3×4 rồi định vị lệch ô. Đồng thời, nhật ký thực nghiệm cũng cho thấy kết quả đúng ở ví dụ này phụ thuộc phần lớn vào việc Coordinator không ép cứng lưới 3×4; ở một lần thử nghiệm khác khi Coordinator gán nhầm đủ 3 hàng × 4 cột, hệ thống đã phủ lưới 3×4 lên toàn ảnh dẫn tới đoán sai thành `8` mà Judge không tự bác bỏ được.

---

### Ví dụ 3. Trích xuất bảng tài chính & Tính toán xác định bằng Python (*Cộng các số trong khung đỏ*)

- **Câu hỏi đầu vào**: *"Sum up all the values in the red boxes. Provide a numeric answer."* (Tính tổng tất cả các giá trị nằm trong khung màu đỏ.)
- **Đáp án chuẩn**: `3,719,043,616` | **Kết quả cuối của hệ thống**: `3,719,043,616` *(Đúng — tổng thời gian 26,38 giây; 16.318 token qua 5 lượt gọi)*
- **Diễn biến từng bước**:
  - **Bước 1 — Điều phối (`Coordinator`, Flash-Lite, 1.933 token)**: Định tuyến sang chiến lược **đọc chi tiết phóng đại** (`zoom_read`) kèm cờ yêu cầu **tính tổng số học** (`sum`), mô tả trọng tâm là các con số nằm trong khung đỏ của cột tổng nợ phải trả.
  - **Bước 2 — Đọc bảng trên ảnh gốc (`Visual Expert`, lượt 1, Flash, 4.000 token, 8,72 giây)**: Đọc đầy đủ **14 khoản mục** và trích xuất chính xác danh sách **14 con số** trong khung đỏ cột `Total` (gồm: `404,771,525`; `103,246,550`; `251,323,521`; `25,250,091`; `143,607,567`; `145,372,981`; `33,723,482`; `20,271,943`; `365,335,000`; `976,110,478`; `24,981,398`; `1,156,208,871`; `16,867,025`; `51,973,184`).
  - **Bước 3 — Kiểm chứng lượt 2 & Bảo toàn thông tin khi crop lệch (`Visual Expert`, lượt 2, 4.626 token, 7,25 giây)**: Do khác biệt quy ước thứ tự tọa độ hộp giữa đầu ra thị giác (`[ymin, xmin, ymax, xmax]`) và hàm cắt của Python (`[xmin, ymin, xmax, ymax]`), ảnh phóng đại ở bước trung gian bị cắt lệch xuống phần nợ dài hạn ở cuối bảng. Tuy nhiên, nhờ cơ chế chỉ dẫn an toàn ở lượt 2 (*nếu ảnh phóng to cắt sai vùng thì dựa vào ảnh gốc để đối chiếu*), mô hình vẫn giữ trọn vẹn danh sách 14 giá trị chuẩn xác từ Ảnh 1.
  - **Bước 4 — Tính tổng bằng công cụ Python (`compute_arithmetic`)**: Toàn bộ 14 giá trị được chuyển sang hàm cộng số thập phân chính xác của Python (`Decimal`), cho ra kết quả tất định là **`3,719,043,616`** thay vì để mô hình tự cộng nhẩm.
  - **Bước 5 — Tổng hợp (`Aggregator`, 980 token) & Thẩm định (`Judge`, 4.779 token)**: Aggregator ưu tiên giá trị từ công cụ tính toán Python; Judge đối chiếu lại với ảnh gốc và ghi nhận phép cộng của Python trước khi phê duyệt đáp án cuối `3,719,043,616`.
- **Đối chiếu mô hình đơn**: `Single Flash` (8,0 giây; 3.276 token) liệt kê tuần tự các con số nhưng câu trả lời bị ngắt giữa chừng ở `"143,60…"` nên không đưa ra được tổng; trong khi `Single Flash-Lite` (1,7 giây; 1.430 token) trích xuất đúng cả 14 con số vào một đoạn mã Python minh họa nhưng không có môi trường thực thi nên tự nhẩm ra `4,017,860,636` — **sai lệch tới +298.817.020** so với tổng thật. Điều này chứng minh khâu thực thi phép tính bằng Python chính là yếu tố quyết định thắng lợi ở các bài toán số học bảng biểu lớn.
