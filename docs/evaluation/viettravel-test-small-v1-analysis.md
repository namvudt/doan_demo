# Phân tích VietTravelVQA: test-small-v1

Job `viettravel-test-small-v1` đã hoàn tất 6/6 câu từ test split. **Chỉ có 2 câu trả lời cuối phù hợp với đáp án tham chiếu qua đối chiếu thủ công của trợ lý**: gác chuông/đỉnh hương và Thác Datanla. Một câu báo `answered` nhưng không trả lời đúng nội dung được hỏi; một câu thất bại do lỗi đọc kết nối; hai câu hỏi gần nhất chưa đủ thông tin đầu vào. Đây chưa phải kết quả được chuyên gia duyệt hoặc accuracy đại diện toàn benchmark.

## Số liệu thực chạy

| Chỉ số | Kết quả |
| --- | --- |
| Dataset | `phunguyendinhkh/VietTravelVQA-v3` |
| Revision | `75d72d93f12f40756e5dfa0775236d3d78483fa4` |
| Model thực chạy | `gemini-3.5-flash` |
| Profile | `evidence-v5-relation-quotes` |
| Thời gian request đầu → kết thúc, giờ Việt Nam | 27/11/2026, 15:02:14 → 15:19:53, khoảng 17 phút 38 giây |
| Mẫu | 6 câu/6 ảnh; 2 Original, 2 KG, 2 Graph |
| Trạng thái trả lời | 3 `answered`, 2 `needs_clarification`, 1 `verification_unavailable` |
| Request provider | 25: 23 thành công, 2 lỗi |
| HTTP 429 / 503 / 504 ghi nhận | 0 / 0 / 1 |
| Request dùng credential dự phòng | 0 |
| Token có usage trả về | 85.107; không bao gồm usage không được trả về khi lỗi |
| Khoảng cách bắt đầu request | Trung vị 30,003 giây; nhỏ nhất 29,991 giây, có dao động đồng hồ/lập lịch |
| Thời gian một câu | Trung bình 158,92 giây; trung vị 144,84 giây; lâu nhất 336,34 giây |
| Câu thất bại toàn luồng trong summary | 1 |
| Câu có ít nhất một lỗi agent khi đọc chi tiết | 2 |
| So khớp chuỗi tham chiếu | Exact match 16,67%; token F1 25,60%; chỉ là chẩn đoán chuỗi |

`completed` nghĩa là job đã ghi xong mọi lần thử, bao gồm câu thất bại. Không đồng nghĩa tất cả API hoặc agent đều thành công. Chính sách giãn request vận hành đúng ở mức khoảng 30 giây và đợt này không ghi nhận 429; chưa đủ để bảo đảm các lượt khác không gặp quota.

## Từng câu

| Case | Nội dung / tham chiếu | Kết quả thực tế | Đánh giá |
| --- | --- | --- | --- |
| `kg_Q10748819_VN_005454_4` | Suy ra Chợ Đà Lạt thuộc tỉnh nào từ tiền đề trong câu hỏi; tham chiếu: **Lâm Đồng** | `answered`, nhưng trả “Công trình trong ảnh có thể là Chợ Đà Lạt…”; 4 request, 167,86 giây | Không đáp ứng câu hỏi. Bản nháp và claim có Lâm Đồng, câu trả lời cuối làm mất thông tin này. |
| `VN_003555_q1` | Tòa nhà chính màu gì? Tham chiếu: **Trắng** | `verification_unavailable`, không có câu trả lời; 2 request, 50,06 giây | Visual gặp `ReadError`. Ảnh kiểm tra trực tiếp có mặt tiền trắng rõ; không có cơ sở quy lỗi cho độ mờ hoặc năng lực nhận màu. |
| `VN_002252_q5` | Loại công trình và vật thể phía trước; tham chiếu: **gác chuông, đỉnh hương** | Trả đúng hai ý và có evidence visual; 4 request, 144,69 giây | Phù hợp tham chiếu và các vật thể nhìn thấy trong ảnh. Không bắt người dùng xác nhận tên chùa để trả lời loại công trình. |
| `graph_Q6941045_VN_004794_1` | Điểm đến gần công trình nhất trong các điểm “được liệt kê”; tham chiếu graph: **Đền thờ vua Hùng, khoảng 0,33 km** | `needs_clarification`, yêu cầu xác nhận bảo tàng; 5 request, 144,98 giây | Không có danh sách điểm đến trong input. Ngoài ra, hai cách viết tên bảo tàng thành hai candidate khác nhau; retrieval không có passage được chấp nhận. |
| `graph_Q586985_VN_002896_3` | Điểm gần địa danh nhất; tham chiếu graph: **Cù Lao Ma, khoảng 16,45 km** | `needs_clarification`; 6 request, 336,34 giây; Knowledge lỗi 504 | Cảnh chim và đất ngập nước chỉ hỗ trợ phỏng đoán Tràm Chim; gate từ chối định danh chắc chắn là hợp lý. Vẫn thiếu tập so sánh và có lỗi hỏi bổ sung sai trọng tâm. |
| `kg_Q10825643_VN_003300_4` | Nhận diện thác tại Đà Lạt; tham chiếu: **Thác Datanla** | Nhận diện `probable` Thác Datanla, `answered`; 4 request, 109,59 giây | Phù hợp tham chiếu; evidence gồm thác nhiều tầng và tượng người phụ nữ mang gùi rót nước. Đây là nhận diện có điều kiện, không phải xác nhận tuyệt đối. |

Đã xem trực tiếp cả 6 ảnh khi phân tích. Việc đối chiếu này là nhận xét kỹ thuật của trợ lý, không thay thế kiểm chứng địa danh/lịch sử độc lập.

## Nguyên nhân theo agent và code

### 1. Câu hỏi quan hệ bị chuyển thành nhận diện, rồi mất đáp án ở bước cuối

Ở câu Chợ Đà Lạt:

1. Slot hỏi “thuộc tỉnh nào” bị gán `evidence_type=identity`.
2. Kế hoạch thực thi chỉ chọn `visual_agent`. `AccuracyContext.prepare()` chỉ duy trì/thêm Knowledge cho slot `historical` hoặc `mixed`, nên việc gán sai loại làm mất đường xử lý kiến thức.
3. Aggregator vẫn viết bản nháp đúng tiền đề: Chợ Đà Lạt → Đà Lạt → Lâm Đồng.
4. Judge trả claim “Chợ Đà Lạt thuộc tỉnh Lâm Đồng” với `kind=identity`, chỉ trỏ tới ảnh, không quotation.
5. Renderer bỏ claim identity khỏi danh sách claim được xuất ra, thay bằng câu nhận diện. Coverage lại coi slot identity đã được giải quyết nếu có câu nhận diện. Kết quả là `answered` nhưng không có đáp án tỉnh trong `final_response`.

Điểm liên quan: `workflow/accuracy.py:120`, `workflow/accuracy.py:655`, `workflow/accuracy.py:662`, `workflow/accuracy.py:748`, `core/coverage.py:46`.

Đây là lỗi hợp đồng giữa ý định câu hỏi, loại slot, loại claim, coverage và văn bản cuối. Không thể sửa bằng cách chỉ yêu cầu model trả lời tự tin hơn. Với câu suy luận từ tiền đề đã nêu, cần trả rõ “Theo các dữ kiện trong câu hỏi, …”; nếu trả lời như sự kiện độc lập thì cần nguồn phù hợp. Ảnh nhận diện không phải bằng chứng cho quan hệ hành chính.

### 2. ReadError chưa được phân loại đúng; 504 vẫn làm giảm chất lượng dù job hoàn tất

`VN_003555_q1` dừng ở Visual với `ReadError`, bị gán `internal_error`, `retryable=false`. Kiểm tra offline bằng `failure_info(httpx.ReadError(...))` tái hiện đúng cách phân loại này. `core/model_errors.py:107` có ReadTimeout/ConnectError/RemoteProtocolError nhưng thiếu ReadError. Lỗi này phù hợp nhóm lỗi transport; log hiện tại không đủ xác định lỗi kết nối xuất phát từ đâu.

Evaluation chủ động đặt `transient_retries=0` tại `core/evaluation_runtime.py:157`; vì thế sửa nhãn retryable thôi chưa làm job tự thử lại. Nếu bổ sung retry, cần cấu hình số lần hữu hạn trong gate, vẫn đếm request và giữ nhịp chờ, không replay case âm thầm hoặc đổi khóa khi 429.

Ở câu Tràm Chim, Knowledge ghi nhận 504. Luồng tiếp tục Aggregator/Judge và có một vòng recovery lấy thêm nguồn, nên trạng thái cuối là hỏi bổ sung thay vì failed. Tổng thời gian 336,34 giây; riêng node Judge là 181,24 giây, gồm review/recovery/review. Nguồn bổ sung chỉ có mô tả tổng quát, không chứng minh đáp án gần nhất và không được trích trong câu trả lời cuối.

### 3. Hai biến thể tên gây bất đồng nhận diện giả

Case bảo tàng có hai tên:

- Bảo tàng Lịch sử **TP. Hồ Chí Minh**.
- Bảo tàng Lịch sử **Thành phố Hồ Chí Minh**.

Hai tên không được resolve trong catalog hiện tại và sinh hai `candidate_*` khác nhau. Visual đã chạy một lượt đối chiếu và Judge đánh giá `probable`, nhưng `check_recognition()` coi `len(candidates)>1` là ambiguous rồi trả `recognition_candidate_unresolved`. UI đưa chính hai cách viết này thành hai lựa chọn xác nhận.

Điểm liên quan: `core/entities.py:143`, `core/entities.py:164`, `core/recognition.py:52`, `core/recognition.py:72`. Cần chuẩn hóa biến thể viết tắt có kiểm soát và canonical entity; không gộp mọi tên giống nhau hoặc các di tích khác địa phương.

Ở câu gác chuông cũng có hai biến thể “Lầu chuông…”/“Gác chuông…”, nhưng slot chỉ hỏi loại công trình và vật thể nên hệ thống vẫn trả lời được. Đây là hành vi nên giữ.

### 4. Có cụm chỉ phạm vi nhưng không có nội dung phạm vi

Cả hai câu graph đều bắt đầu bằng “Trong số…”, nhưng không truyền danh sách các điểm đến. `nearest_scope_missing()` chỉ kiểm tra sự xuất hiện của marker, nên trả **false** cho cả hai. Điều này khiến câu hỏi bổ sung ưu tiên xác nhận danh tính thay vì xin danh sách hoặc khu vực so sánh.

Điểm liên quan: `core/questions.py:44`, `core/questions.py:53`, `workflow/accuracy.py:703`. Cần phân biệt “trong số A, B, C” hoặc context chứa danh sách thật với “trong số các điểm được liệt kê” mà không có danh sách.

Metadata benchmark có `path` từ `graph.json` dẫn đến đáp án và khoảng cách. Adapter hiện truyền ảnh + question, không truyền path/answer làm bằng chứng; không nên đưa gold path vào prompt để cải thiện điểm. Hai record đều có `review_status=llm_paraphrased_from_graph_pending_human_review`. Với bài toán open-world hiện tại, cần tách nhóm thiếu context này khi báo cáo; nếu xây track có graph/context, phải định nghĩa dữ liệu được phép dùng và chống rò rỉ riêng trước khi đánh giá.

### 5. Retrieval và observability còn hạn chế

Ở case bảo tàng, retrieval thực hiện 2 query, 8 HTTP request, thấy 6 candidate source nhưng từ chối cả 6 với `empty_passage`; `search_status=empty`. Chưa có đủ dữ liệu để kết luận do redirect, loại trang, API extraction hay nguyên nhân khác. Cần log thêm trạng thái extract/redirect/disambiguation và lỗi từng tài liệu, giữ loại bỏ passage rỗng.

Trong `summarize()`, `technical_failures` chỉ đếm status toàn luồng `failed`/`unverified` (`scripts/evaluation_job.py:145`). Nó bỏ qua lỗi Knowledge 504 khi kết quả cuối là hỏi bổ sung. Cần thêm số case có lỗi agent, lỗi theo node/provider và số lượt recovery; giữ riêng failure toàn luồng.

Exact match/F1 chỉ đo tương đồng chuỗi, không kiểm tra nguồn hoặc quan hệ. Với các slot toàn identity, scorer còn dùng `recognition.name` thay văn bản cuối (`scripts/evaluation_job.py:159`). Vì vậy không thể dùng các số này hoặc tỷ lệ `answered` làm accuracy chính thức.

## Thứ tự sửa đề xuất

| Ưu tiên | Việc cần làm | Điều kiện kiểm tra |
| --- | --- | --- |
| P0 | Kiểm tra ý định → slot → claim → final answer; tách quan hệ hành chính khỏi nhận diện; giữ suy luận có điều kiện từ tiền đề | Hỏi tỉnh phải trả tỉnh hoặc nêu thiếu căn cứ; không được báo answered chỉ vì nhận diện ra tên chợ. |
| P0 | Phân loại ReadError là transport; cấu hình retry hữu hạn qua evaluation gate | Lỗi mạng không bị ghi thành lỗi nội bộ không retry; mọi request bổ sung vẫn có budget/checkpoint/pacing. |
| P1 | Kiểm tra nội dung scope và hỏi đúng thông tin thiếu trước retrieval tốn kém | Có marker nhưng không có danh sách/radius/context vẫn yêu cầu bổ sung scope; không bịa điểm gần nhất. |
| P1 | Chuẩn hóa alias/viết tắt có kiểm soát | Hai cách viết tên cùng bảo tàng không thành hai lựa chọn; vẫn giữ riêng địa điểm khác nhau. |
| P1 | Chẩn đoán passage rỗng và thống kê lỗi từng agent | Báo đủ 2 case có lỗi agent, đồng thời vẫn biết 1 case thất bại toàn luồng. |
| P2 | Cải thiện cách chấm theo ý nghĩa, bằng chứng và khả năng trả lời | Tách lỗi model, thiếu context, lỗi provider; kiểm tra câu trả lời cuối, không chỉ tên nhận diện hoặc trạng thái. |

Không thay prompt, gate hay chạy lại API trong lượt phân tích này. Khi dùng các mẫu này để tinh chỉnh, cần chuyển chúng sang nhóm phát triển và chọn test mới để đo lại; seed và hash của lần chạy đầu vẫn giữ nguyên.

## Artifact

- Tổng hợp gốc: `reports/evaluation/jobs/viettravel-test-small-v1/summary.json`.
- Kết quả và dữ liệu từng agent: `reports/evaluation/jobs/viettravel-test-small-v1/shards/*/predictions.json`.
- Request provider/checkpoint: `shards/*/predictions.run.json` trong cùng job.
- Audit được rút từ kết quả gốc: `reports/evaluation/jobs/viettravel-test-small-v1/agent-trace-audit.json`.
- Manifest/provenance/preflight: `data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/test-small-v1.*`.

Raw artifact và ảnh giữ trong thư mục local bị gitignore. Báo cáo này không chứa credential.
