# Job đánh giá VietTravelVQA

## Pilot validation v2 trước benchmark đầy đủ

V2 sửa trích xuất chủ thể có lẫn vị ngữ, phân loại câu hỏi tỉnh/thành và phục hồi
metadata preflight. Probe metadata có retry/cooldown, dùng chung ngân sách request;
checkpoint ghi riêng `provider_metadata_requests` và `provider_generation_requests`.
401/403 là lỗi cấu hình, 429 dừng theo quota, timeout/503 có số lần thử giới hạn.
Resume giữ nguyên các sample đã ghi, kể cả sample lỗi; không tự replay request đã tính phí.

`minimal_complete_v2` yêu cầu đáp án ngắn nhất nhưng đủ mọi ý câu hỏi. Câu mô tả hoặc
giải thích được dùng câu/đoạn đầy đủ. Flash và Flash Lite dùng cùng hợp đồng, không
ép đoán khi thiếu thông tin. Multiagent dùng `benchmark_answer.mode: grounded`:
Judge vẫn xuất claim đầy đủ, `answer_text` chỉ là phép trích xuất giá trị đơn được
kiểm tra lại. Phép chiếu không thêm lượt gọi model, không thêm dữ kiện và không
đổi trạng thái hay gỡ bất định. Báo cáo giàu bằng chứng vẫn ở `judge_report`;
`final_response` dùng để chấm không mang bullet, citation hay lời hỏi tiếp.

Suy luận công dụng thị giác hiện chỉ hỗ trợ hẹp trường hợp vạch sân → có thể dùng
cho thể thao/vui chơi. Phải có quotation nguyên văn của quan sát ảnh và giữ điều kiện;
không suy môn thể thao cụ thể, niên đại, vật liệu hay sự kiện lịch sử theo ngoại lệ đó.
Các loại suy luận khác tiếp tục cần bằng chứng theo hợp đồng cũ.

Pilot gồm **24 câu validation**, 8 câu mỗi nguồn, 24 ảnh khác nhau, chọn theo seed,
loại câu hỏi và metadata; không chọn theo nhãn hoặc kết quả model. Loại ID/ảnh/URL
nguồn đã dùng ở các lượt trước. V2 lưu riêng manifest, provenance, snapshot và engine
hash; các kết quả v1 được bảo toàn. Hai lượt chạy không được trộn chung thành một
benchmark. Các ví dụ test đã xem và ảnh/nguồn liên quan được đánh dấu phát triển;
thống kê nhãn toàn test đã được dùng để thiết kế hợp đồng nên không tuyên bố test
hoàn toàn chưa được quan sát trong quá trình phát triển.

```powershell
# Chỉ chuẩn bị một lần, không ghi đè pilot đã tồn tại:
.venv/Scripts/python.exe -m scripts.prepare_eval_v2
# Chạy tuần tự multiagent -> Flash -> Flash Lite trên cùng 24 câu:
.venv/Scripts/python.exe -m scripts.eval_v2_pilot run
.venv/Scripts/python.exe -m scripts.eval_v2_pilot status
```

Nghỉ 5 giây giữa sample, không nghỉ thường lệ giữa các model call. Giới hạn pilot
multiagent là 600 request SDK, mỗi baseline 100, tối đa 4 giờ/job; mỗi batch 8 câu.
Runner dừng nếu một job pause. Kiểm tra checkpoint rồi mới dùng `--resume`; không
khởi chạy worker thứ hai trong lúc worker cũ còn chạy. Runner không tự khởi động
benchmark toàn test.

Trước benchmark đầy đủ, pilot phải hoàn tất và không có lỗi kỹ thuật chưa xử lý;
kiểm tra thủ công phần trả lời đầy đủ, claim/bằng chứng, đếm/OCR và các trường hợp
thiếu căn cứ hoặc mâu thuẫn. Thiếu nguồn đúng là một kết quả cần báo cáo, không ép
thành câu trả lời chắc chắn để vượt kiểm tra. Giữ EM/F1 trên đúng `final_response`
cho mọi hệ; báo cáo thêm trạng thái slot, tỷ lệ có đáp án, nhóm nguồn/độ dài nhãn,
token, model yêu cầu/model trả về và generation/metadata request riêng. Không chọn
prompt hay metric dựa trên điểm test sau khi đã chạy.

Phân tích process và hiệu năng cập nhật ngày 30/11/2026: [nút thắt theo agent, thời gian/token, protocol benchmark và kế hoạch khắc phục](evaluation/benchmark-performance-audit-20261130.md).

Đánh giá toàn test theo yêu cầu mới: [hai baseline single-model Flash → Flash-Lite, cách chạy và theo dõi](evaluation/single-model-baselines-20261130.md). Campaign này chưa chạy multi-agent; profile ép trả lời được chuẩn bị riêng cho giai đoạn sau.

## Tập test nhỏ mới: `viettravel-test-small-v1`

Job đã hoàn tất 6/6. Xem [phân tích kết quả và nguyên nhân theo agent](evaluation/viettravel-test-small-v1-analysis.md): 3 câu báo `answered` nhưng chỉ 2 câu trả lời cuối phù hợp tham chiếu qua đối chiếu kỹ thuật; 2 case có lỗi agent, trong đó 1 case thất bại toàn luồng. Chưa phải accuracy được người có chuyên môn duyệt.

Job mới dùng **6 câu từ test split**, gồm 2 `original`, 2 `kg_generated`, 2 `graph_generated`, seed `20261128` và revision dataset đang được pin. Chọn theo metadata, không dựa vào đáp án hoặc kết quả model. Loại các case calibration, smoke và validation đã chạy, cùng tên file ảnh, nguồn ảnh chuẩn hóa và QID đã biết. Giữa các mẫu mới cũng không lặp ảnh/nguồn ảnh/QID đã biết. QID thiếu và các biến thể ảnh vẫn có thể gây trùng thực thể; đây là phép thử nhỏ, chưa đại diện toàn benchmark.

| Case ID | Nhóm |
| --- | --- |
| `kg_Q10748819_VN_005454_4` | KG |
| `VN_003555_q1` | Original |
| `VN_002252_q5` | Original |
| `graph_Q6941045_VN_004794_1` | Graph |
| `graph_Q586985_VN_002896_3` | Graph |
| `kg_Q10825643_VN_003300_4` | KG |

Preflight local xác nhận 6 ảnh hợp lệ, 6 hash SHA-256 khác nhau và không trùng nội dung với 10 ảnh đã dùng trước. Chi tiết lưu tại `data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/test-small-v1.preflight.json`. Việc so hash chỉ phát hiện ảnh giống hệt byte, không chứng minh độc lập về ngữ nghĩa.

Cấu hình job ở `config/evaluation/viettravel-test-small-job.yaml`: shard 3 câu, tối đa 54 request provider và ngưỡng thời gian 4 giờ. Dùng profile hiện tại, không sửa prompt dựa trên nhãn của tập mới. Policy giữ khoảng cách tối thiểu 30 giây giữa các request generation, 20 giây giữa các câu; 429 tạm dừng và lưu cooldown, không đổi khóa để vượt quota. Cơ chế 503 và khóa dự phòng qua biến môi trường giữ như các job trước.

Chạy từ thư mục repo. Lệnh chuẩn bị và tạo job từ chối ghi đè; chỉ dùng khi artifact chưa tồn tại:

```powershell
.venv/Scripts/python.exe -m scripts.prepare_viettravel_small --split test --seed 20261128 --per-source 2 --output-name test-small-v1 --exclude-entities --exclude-manifest data/evaluation/viettravel-smoke/manifest.json --exclude-manifest data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/calibration.json --exclude-manifest data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/validation-small-v1.json
.venv/Scripts/python.exe -m scripts.evaluation_job create --definition config/evaluation/viettravel-test-small-job.yaml --manifest data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/test-small-v1.json
.venv/Scripts/python.exe -m scripts.evaluation_job run reports/evaluation/jobs/viettravel-test-small-v1 --live
```

Theo dõi hoặc yêu cầu dừng sau câu hiện tại; không khởi chạy worker thứ hai khi job đang chạy:

```powershell
.venv/Scripts/python.exe -m scripts.evaluation_job status reports/evaluation/jobs/viettravel-test-small-v1
.venv/Scripts/python.exe -m scripts.evaluation_job pause reports/evaluation/jobs/viettravel-test-small-v1
```

Kết quả từng agent, bằng chứng và câu trả lời nằm trong `reports/evaluation/jobs/viettravel-test-small-v1/shards/*/predictions.json`; checkpoint request trong `predictions.run.json`, tổng hợp trong `summary.json`. Không dùng số câu `answered` hay so khớp chuỗi làm accuracy đã được kiểm chứng. Nếu tiếp tục tinh chỉnh trên các case này, phải đánh dấu chúng là đã dùng cho phát triển ở những lần đánh giá sau. Job test đầy đủ vẫn để nguyên, không khởi chạy cùng đợt này.

## Bản sửa sau phân tích log 6 câu

Job so sánh `viettravel-validation-small-v2` dùng lại đúng manifest của `small-v1`, không ghi đè kết quả cũ. Cấu hình tạo job: `config/evaluation/viettravel-small-job-v2.yaml`. Các câu này đã được dùng để phát triển luồng; kết quả v2 là hồi quy trên validation, không phải đánh giá test độc lập.

Profile hiện dùng catalog nhãn Việt Nam kế thừa Hà Nội, không chứa đáp án benchmark. Chủ thể được nêu rõ trong câu hỏi tách khỏi nhận diện ảnh; quốc gia và giá trị đáp án không trở thành ứng viên công trình. Quan sát ảnh hoàn tất trước tra cứu; bất đồng nhận diện có tối đa một lượt đối chiếu theo `recognition.max_disambiguation_rounds`.

Verifier bắt buộc trả `claims` và `slot_assessments`; slot visual/kiến thức báo `complete` phải có claim supported. `verifier_contract_retries` giới hạn một lần sửa cấu trúc; lỗi lặp lại trả `invalid_verifier_response`, không âm thầm chuyển thành thiếu nguồn. Output đề xuất, lỗi hợp đồng và claim sau gate nằm trong `node_metadata.judge.review_diagnostics`; SSE/API steps và LangSmith có dữ liệu tương ứng được lọc credential.

Tra cứu có `relation_aware`, `require_relation_coverage`, `relation_rules`, `max_http_requests`. Tín hiệu coverage chỉ sàng lọc ứng viên nguồn bằng từ khóa, không chứng nhận đúng sự kiện. Recovery bỏ query đã chạy và dùng ngân sách HTTP còn lại. Câu hỏi gần nhất cần phạm vi so sánh cùng bằng chứng khoảng cách; hệ thống không lấy graph/reference benchmark làm nguồn trả lời.

Đếm bật `perception.require_count_grounding`: mỗi instance có loại đối tượng, mức xác định và box `x_min,y_min,x_max,y_max`. Backend chặn box mâu thuẫn hướng, trùng instance, loại chưa chắc và tổng không khớp; không tự đảo x/y. Giới hạn 20 observations/refs; số 0 chưa có bằng chứng phủ định toàn cảnh sẽ không tự được coi là đúng. Grounding vẫn phụ thuộc model và cần duyệt ảnh khi lớp đối tượng không rõ.

Các mã `no_retrieved_sources`, `no_supporting_source`, `invalid_visual_grounding`, `count_grounding_missing`, `object_class_uncertain` làm rõ nguyên nhân. `missing_source` còn giữ để client cũ đọc được; nó không khẳng định hệ thống chưa lấy nguồn.

```powershell
uv run --locked python -m scripts.evaluation_job create --definition config/evaluation/viettravel-small-job-v2.yaml --manifest data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/validation-small-v1.json
uv run --locked python -m scripts.evaluation_job run reports/evaluation/jobs/viettravel-validation-small-v2 --live
```

Job v2 giữ khoảng cách 30 giây/request và 20 giây/case, giới hạn 54 request để có chỗ cho recheck/repair. 429 dừng và cooldown; 503 theo fallback có giới hạn như v1. Không khởi động job toàn bộ test trong đợt này.

### Kiểm tra lại quan hệ trong quotation

`small-v2` hoàn tất 6/6 nhưng việc đọc từng quotation phát hiện hai claim quốc gia dùng đoạn không trực tiếp chứng minh quan hệ, cùng một câu “gần nhất” bị thay bằng địa hình xung quanh. Không coi trạng thái `answered` hoặc đáp án xếp hạng trùng chuỗi là độ đúng: case Bút Tháp trong v2 nhận diện thành Chùa Keo dù tên hạng di tích trùng tham chiếu.

Job `viettravel-validation-relations-v3` chạy lại 3 ca Lý Sơn, Sơn La và Mũi Cà Mau sau sửa, giữ dữ liệu v1/v2 nguyên trạng. Manifest subset bảo toàn provenance và đánh dấu cả ba là đã dùng để phát triển. Các kết quả chỉ dùng kiểm thử hồi quy; các chỉ số chuỗi của phần đã xem không được dùng để tuyên bố accuracy độc lập.

`claim_policy.require_relation_quote` yêu cầu quotation chứng minh đúng quan hệ trong câu hỏi. `source_relation_rules` cho phép thay các mẫu hỏi, mẫu nhận diện object và mẫu quotation bằng cấu hình; `{subject}`/`{object}` là placeholder được escape khi khớp tên. Các gate chỉ bao phủ một số cấu trúc quốc gia và gần nhất, không phải bộ chứng minh ngữ nghĩa tổng quát. Nếu câu diễn đạt không được hỗ trợ thì giữ thiếu căn cứ, không tự nới để khớp nhãn benchmark.

`questions.nearest_patterns`, `nearest_terms`, `nearest_scope_terms`, `require_nearest_scope` điều khiển nhận diện câu so sánh gần nhất. Luồng giữ lại điều kiện gốc khi Coordinator làm mất; thiếu phạm vi so sánh thì hỏi phạm vi/danh sách, không hỏi lại danh tính nếu danh tính không phải nút thắt. Chỉ có khoảng cách tới một điểm chưa chứng minh điểm đó gần nhất trong tập đang xét.

```powershell
uv run --locked python -m scripts.evaluation_job create --definition config/evaluation/viettravel-relation-retest.yaml --manifest data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/validation-relations-v3.json
uv run --locked python -m scripts.evaluation_job run reports/evaluation/jobs/viettravel-validation-relations-v3 --live
```

Job `viettravel-validation-small-v1` dùng **6 câu validation**, chọn theo seed `20261127` từ revision `75d72d93f12f40756e5dfa0775236d3d78483fa4`: 2 câu mỗi nhóm `original`, `kg_generated`, `graph_generated`, trên 6 ảnh khác nhau. Loại các câu và nguồn ảnh trùng với nhóm calibration trước. Đây là phép thử kỹ thuật và khám phá, không đại diện cho toàn bộ dữ liệu; split theo ảnh vẫn có thể trùng di tích, biến thể ảnh hoặc kiến thức đã học.

Profile `config/evaluation/viettravel-adapted.yaml` tách khả năng nhìn cảnh với đọc chữ, chỉ kích hoạt OCR khi câu hỏi có dấu hiệu cần đọc chữ, hướng dẫn box và ID bằng chứng, ưu tiên câu trả lời ngắn. Các gate nguồn và bằng chứng vẫn được áp dụng. Đây là điều chỉnh prompt/luồng, chưa huấn luyện trọng số.

Đợt mẫu trước trên 3 câu validation cho thấy baseline gặp 2 lỗi 504 và trả lời một câu đếm tháp. Sau điều chỉnh, hệ thống nhận diện và đếm tháp được; câu lịch sử ban đầu bị từ chối do Verifier dùng nhầm source ID làm evidence ID. Sau khi làm rõ hợp đồng ID, một lượt review tái sử dụng ảnh và nguồn đã trả lời được có citation. Khác biệt về timeout và provider khiến các lượt này chưa đủ để kết luận mức cải thiện accuracy. Kết quả và nguồn gốc local ở `reports/evaluation/viettravel-adaptation-20261127/`.

Job giãn **30 giây giữa các request generation**, 20 giây giữa các câu; qua ranh giới shard hoặc resume vẫn giữ giới hạn 30 giây. Độ trễ thực tế có thể dài hơn. Lỗi 503 dùng khóa dự phòng sau chờ và lưu slot credential, không lưu khóa; 429 tạm dừng với cooldown, không đổi khóa để vượt quota. Giới hạn job nhỏ là 36 request, 4 giờ và 2 lần nghỉ tăng dần khi 503. Ba lỗi kỹ thuật liên tiếp sẽ tạm dừng. Các giới hạn này không kiểm soát ứng dụng khác dùng chung project/key.

Các trường `reference_exact_match` và `reference_token_f1` chỉ so khớp chuỗi với câu trả lời upstream đã bỏ dấu; không phải metric chính thức, không phải độ chính xác lịch sử được người duyệt. Cần đối chiếu từng kết quả, nguồn, khả năng trả lời và lỗi kỹ thuật. Dữ liệu KG sinh tự động chưa được duyệt; kết quả lỗi kỹ thuật không được coi là đáp án lịch sử sai.

## Theo dõi và điều khiển

Tại thư mục repo:

```powershell
uv run --locked python -m scripts.evaluation_job status reports/evaluation/jobs/viettravel-validation-small-v1
uv run --locked python -m scripts.evaluation_job pause reports/evaluation/jobs/viettravel-validation-small-v1
```

Lệnh pause yêu cầu dừng sau case đang xử lý; không gửi thêm case sau khi nhận yêu cầu. Trạng thái/case, thời điểm request, hạn mức và kết quả được ghi vào thư mục job trong `reports/`, bị gitignore. Đọc `summary.json`, `state.json` và `shards/*/predictions.json`; ảnh và reference được giữ trong `data/evaluation/` bị gitignore.

Nếu job dừng với cooldown hoặc lỗi kỹ thuật, xem state và nguyên nhân trước khi tiếp tục. Resume bỏ qua case đã ghi, kể cả case thất bại; vì vậy phải báo số case lỗi riêng. Khi tiến trình bị dừng đột ngột, checkpoint có `active_case_id` và file `.lock` có thể còn lại. Xác minh tiến trình PID đã kết thúc và lưu trạng thái trước khi xử lý thủ công; không tự xóa lock hay replay case đang dở vì request có thể đã được tính phí.

Job test đầy đủ 1.893 câu chỉ được tạo sẵn; không được khởi động trong đợt thử nhỏ này. Khi cần tạo job mới, chọn manifest, config, ngân sách và split rõ ràng; không dùng các câu test đã xem như test độc lập. Với toàn bộ test, 20 case đã xem hoặc có chung URL nguồn ảnh với calibration được đánh dấu, nhưng cách so URL chưa phát hiện mọi ảnh trùng và thực thể trùng.

## Tái tạo job nhỏ

```powershell
uv run --locked python -m scripts.prepare_viettravel_small
uv run --locked python -m scripts.evaluation_job create --definition config/evaluation/viettravel-small-job.yaml --manifest data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/validation-small-v1.json
uv run --locked python -m scripts.evaluation_job run reports/evaluation/jobs/viettravel-validation-small-v1 --live
```

Lệnh `create` từ chối ghi đè job đã tồn tại. Job ghi hash manifest, cấu hình và code engine; nếu code hoặc cấu hình thay đổi, cần tạo job so sánh riêng để kết quả có thể tái lập. Khóa dự phòng chỉ cấu hình bằng `GEMINI_FALLBACK_API_KEY` trong `.env` local.
