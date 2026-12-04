# Cải tiến luồng hệ thống và kiểm thử hồi quy — 30/11/2026

## Phạm vi

Thay đổi luồng xử lý dùng chung của LangGraph, API và Streamlit theo [audit process](evaluation/benchmark-performance-audit-20261130.md). Giữ nguyên evaluation runner, scorer, adapter VietTravel, chính sách pacing và profile trong `config/evaluation/`. Job hồi quy mới dùng các hàm đánh giá sẵn có, với bốn câu đã xem; không phải phép đo accuracy độc lập.

Các file evaluation được lưu SHA-256 trước lượt live tại `reports/evaluation/flow-improvement-20261130/evaluation-contract.json` để kiểm tra lại sau khi triển khai. Các sửa đổi từ những lượt làm việc trước vẫn được giữ nguyên trong working tree.

## Thay đổi đã triển khai

### Câu hỏi và đáp án giữ đúng mục tiêu

- Chuẩn hóa slot hỏi tỉnh/quốc gia/xếp hạng khỏi `identity`; với câu một slot, giữ câu hỏi gốc khi planner làm lệch thuộc tính.
- Kiểm tra loại claim và loại slot. Không dùng tên nhận diện để đánh dấu đã trả lời tỉnh hoặc thuộc tính khác.
- Nhận diện chung toàn ảnh không tự trả lời nhiều câu hỏi về những công trình ở các vùng khác nhau.
- Giữ cách trả lời nhận diện có điều kiện cho các diễn đạt thông thường; không yêu cầu biển tên nếu tổ hợp đặc điểm ảnh có căn cứ.
- Chỉ đặt riêng ứng viên bối cảnh khi nó được gắn rõ `generic_appearance`/`none` và ứng viên chính có đủ quan sát cùng bằng chứng phân biệt. Hai ứng viên có hỗ trợ mạnh, ứng viên không có báo cáo hỗ trợ, hoặc bất đồng với Coordinator vẫn giữ mơ hồ. Các gợi ý bị đặt riêng vẫn có trong metadata/candidate_support để audit.

### Suy luận từ tiền đề là câu trả lời có điều kiện

Rule backend hữu hạn hỗ trợ chuỗi vị trí tường minh dạng A nằm ở B, B nằm trong C, hỏi tỉnh/quốc gia của A. Rule không dùng đáp án benchmark hoặc trí nhớ model. Kiểm tra chủ thể, quan hệ, cấp hành chính đã biết và câu hỏi được trả lời; từ chối phủ định, lựa chọn mơ hồ, chuỗi không nối hoặc chỉ thị thêm.

Slot phải khớp toàn bộ câu hỏi quan hệ đơn hoặc chính câu hỏi tiền đề gốc; tên ghép khác như “Chùa Cổng A” không được dùng tiền đề chỉ nói về “Cổng A”. Câu hỏi compound còn thêm năm khởi dựng không được đánh dấu hoàn tất bằng kết luận tỉnh. Các nhãn cấp hành chính mâu thuẫn hoặc quốc gia bị hỏi như tỉnh bị từ chối; không suy loại hành chính chưa được biết như một sự kiện đã xác minh.

Kết luận bắt đầu bằng **“Theo các dữ kiện trong câu hỏi, …”**. Evidence `kind=premise` giữ nguyên câu hỏi làm dữ kiện giả thiết, tách khỏi `source` lịch sử. Claim không được bỏ điều kiện hoặc thêm sự kiện khác. Bằng chứng này được giữ khi Visual đối chiếu lại và khi chỉ chạy lại bước review; API/steps và Streamlit vẫn quan sát được provenance.

Đây không phải xác minh dữ kiện người dùng là đúng ngoài thực tế. Dạng suy luận không được hỗ trợ sẽ tiếp tục đi theo luồng nguồn/kiểm chứng thông thường.

### Scope nearest và recovery

- “Trong số…” không đủ nếu chưa có danh sách; kiểm tra tên lựa chọn, bán kính dương hoặc vùng giới hạn.
- Nhận thêm diễn đạt “lân cận nhất”; continuation dùng cùng kiểm tra scope.
- Bỏ truy xuất Knowledge khi toàn bộ phần kiến thức chỉ thiếu scope nearest. Vẫn xử lý câu lịch sử độc lập hoặc phần visual có căn cứ.
- Hỏi đúng danh sách/khu vực còn thiếu; không dùng gợi ý nhận diện thay scope.
- Recovery chỉ đưa vào review lại nguồn mới có nội dung, đúng chủ thể, có tín hiệu quan hệ đang thiếu và không lặp passage. Tín hiệu lexical chỉ là bước sàng lọc; gate quotation/claim vẫn bắt buộc.

### Alias và retrieval

Chuẩn hóa có kiểm soát `TP.`/`TP` thành `Thành phố` trong ID ứng viên, catalog, source matching và truy vấn. Không fuzzy merge tên, không gộp địa điểm khác địa phương và không gộp lầu/gác tùy tiện. Passage/quotation/locator gốc không bị viết lại.

### Transport và lỗi kết nối

- `httpx.ReadError` và các lỗi transport liên quan dùng chung bộ phân loại với retry gateway.
- Retry vẫn tuân theo config call/deadline; evaluation hiện đặt `transient_retries=0` nên đợt live không được tự thêm retry transport. Chính sách 429/503 hiện có giữ nguyên.
- Ảnh bằng chứng/canonical hash/kích thước/tọa độ giữ nguyên. Ảnh gửi provider được encode rõ MIME; profile hệ thống dùng JPEG quality 95 cùng độ phân giải để giảm payload.
- Metadata call có `image_transport_bytes`, `image_transport_mime`, `image_encode_seconds`; các trường này được cho phép trong logging/trace. Không chứa ảnh nhị phân hoặc credential.
- Metadata transport được gắn vào model span thật của LangSmith, gồm cả đường thành công/lỗi/stream. Lỗi đối chiếu Visual tùy chọn giữ thêm `disambiguation_failure` có cấu trúc, bên cạnh tên loại lỗi cũ.

Đo offline trên sáu ảnh: tổng PNG canonical 37.496.931 byte, JPEG transport 10.935.236 byte, giảm khoảng **70,8%**. Đây là số đo bytes, chưa chứng minh tăng chất lượng hoặc giảm latency provider tương ứng.

## Luồng sau sửa

```mermaid
flowchart TD
    A[Ảnh và câu hỏi] --> B[Coordinator và kiểm tra ý định slot]
    B --> C[Visual và canonical aliases]
    B --> D[Kiểm tra chuỗi tiền đề tường minh]
    C --> E{Phần kiến thức có đủ context?}
    E -->|Đủ và cần nguồn| F[Retrieval và Knowledge]
    E -->|Thiếu scope nearest| G[Giữ phần có căn cứ và chuẩn bị hỏi scope]
    E -->|Chỉ suy luận tiền đề| H[Evidence premise có điều kiện]
    D --> H
    F --> I[Aggregator]
    G --> I
    H --> I
    I --> J[Judge và gate theo từng slot]
    J --> K{Nguồn mới có thể bù đúng phần thiếu?}
    K -->|Có| L[Recovery hữu hạn rồi kiểm chứng lại]
    L --> J
    K -->|Không hoặc đã xong| M[Renderer giữ đáp án và mức bất định]
    M --> N[API, SSE và Streamlit]
```

Aggregator và Judge vẫn được giữ. Lượt này chưa thử loại bỏ Aggregator hoặc đổi model/thinking; tránh gộp thêm thay đổi chưa được đối chiếu.

## Cấu hình

Trong `config/hanoi-evidence.yaml`:

```yaml
image_transport:
  codec: jpeg            # png để quay lại transport không nén mất dữ liệu
  jpeg_quality: 95       # 70..100, chỉ áp dụng cho jpeg
  max_encoded_bytes: 20000000
```

Trong cấu hình accuracy, các giá trị mặc định mới có thể override:

```yaml
accuracy:
  questions:
    enforce_slot_intent: true
    allow_explicit_premise_inference: true
```

Tiếp tục có thể cấu hình `nearest_patterns`, `nearest_scope_terms`, `max_disambiguation_rounds`, `max_recovery_rounds` và ngân sách retrieval. Không tăng độ tự tin hoặc bỏ kiểm chứng nguồn để tăng số `answered`.

## Kiểm thử

- Suite offline của bản cuối: **528 passed**; Ruff check/format và `git diff --check` qua. JUnit bản cuối thay thế số đo suite 515 test trước đó.
- Test bao phủ intent/claim/coverage, conditional provenance, alias/địa phương, scope và continuation, nguồn recovery, lỗi transport/budget và bytes/MIME ảnh.
- Đã kiểm tra bổ sung round trip API/worker/result/steps cho câu trả lời có premise; không gọi model thật trong test này.
- JUnit: `reports/evaluation/flow-improvement-20261130-offline.xml`.

Job live: `viettravel-system-regression-v2`, bốn câu từ tập test đã phân tích, model `gemini-3.5-flash`, tối đa 32 request, shard 2, nghỉ 30 giây/request và 20 giây/case. Bốn câu được đánh dấu development-exposed trong provenance của manifest hồi quy; không thay thuật toán chấm.

Theo dõi bằng runner hiện có:

```powershell
.venv/Scripts/python.exe -m scripts.evaluation_job status reports/evaluation/jobs/viettravel-system-regression-v2
```

Job `viettravel-system-regression-v2` đã hoàn tất; đối chiếu bốn case cùng ID: 17 → 14 request, 57.872 → 41.931 token có usage, tổng case time 699,25 → 616,95 giây. Không xem đây là A/B hiệu năng được kiểm soát: lỗi provider, nội dung model và thời gian đáp ứng khác nhau; một câu kết thúc sớm ở Coordinator 504. Case bảo tàng còn có một lượt Visual đối chiếu lỗi được ghi ở metadata.

Sau kiểm tra trường hợp biên và ứng viên bối cảnh yếu, job `viettravel-system-regression-v3` dùng đúng hai case màu/bảo tàng để test bản cuối, cùng pacing/runner/scorer và vẫn chỉ là regression trên mẫu đã xem. Job đã hoàn tất 2/2, dùng **8 request, 26.537 token có usage, không có lỗi agent hoặc HTTP 429/503/504**. Không ghi đè các job cũ.

| Mẫu | Kết quả mới nhất | Lượt live | Thời gian case | Request |
| --- | --- | --- | ---: | ---: |
| Chợ Đà Lạt thuộc tỉnh nào? | Trả **Lâm Đồng**, giữ điều kiện “Theo các dữ kiện trong câu hỏi…” | v2; replay bản cuối offline giữ nguyên đáp án | 236,77 giây | 4 |
| Tòa nhà màu gì? | Trả **tường màu trắng**, không còn lỗi ở lượt mới nhất | v3, bản cuối | 102,92 giây | 4 |
| Điểm gần bảo tàng nhất? | Giữ nhận diện **Bảo tàng Lịch sử Thành phố Hồ Chí Minh** ở mức probable; hỏi danh sách/khu vực/bán kính, không hỏi lại danh tính | v3, bản cuối | 142,78 giây | 4 |
| Điểm gần Tràm Chim nhất? | Giữ phần quan sát và gợi ý nhận diện có điều kiện; hỏi scope, không bịa địa điểm gần nhất | v2; replay bản cuối offline giữ nguyên đáp án | 135,69 giây | 4 |

Cả hai case nearest mới nhất không có call Knowledge hoặc recovery. Ở bản cuối, mẫu bảo tàng có một lượt Visual; test offline riêng xác nhận hai biến thể TP./Thành phố được gộp và gợi ý bối cảnh generic không gây lượt đối chiếu thừa. Không kết luận cảnh chim/đầm lầy đủ để xác định chắc Tràm Chim: nhận diện còn phụ thuộc đánh giá model và cần dữ liệu được duyệt để hiệu chuẩn.

Tổng hai job hồi quy là **6 lần thử trên 4 câu, 22 request**; ghi nhận **1 Coordinator 504 ở v2**, không có 429/503. Lỗi Visual đối chiếu tùy chọn ở v2 vẫn giữ trong artifact, không bị xóa khi chọn kết quả mới nhất. Bảng trên tổng hợp hai phiên bản có ghi rõ; không phải một lần chạy 4 mẫu độc lập trên cùng code và không phải số đo accuracy của benchmark.

Kiểm tra bổ sung bằng replay ba record có review từ v2 qua code cuối: tỉnh và Tràm Chim giữ nguyên final response; mẫu bảo tàng giữ nhận diện có điều kiện sau khi đặt riêng gợi ý bối cảnh yếu. Case lỗi Coordinator không có review để replay, được test live lại ở v3. Replay không gọi model và không thay thế test live.

JSON có thể review/commit riêng: [đối chiếu từng case, lỗi và hash](evaluation/system-flow-regression-20261130.json). Raw artifact giữ tại `reports/evaluation/jobs/viettravel-system-regression-v2/` và `viettravel-system-regression-v3/`; phép đối chiếu/replay tại `reports/evaluation/flow-improvement-20261130/`.

Đã so SHA-256 và xác nhận không sửa `scripts/evaluate.py`, `scripts/evaluation_job.py`, `scripts/viettravel.py`, `core/evaluation.py`, `core/evaluation_runtime.py`, profile evaluation và pacing. Model, cách chấm và thuật toán lấy mẫu hiện có giữ nguyên; job mới chỉ chọn các mẫu chẩn đoán đã được phân tích.
