# VietTravelVQA-v3: baseline single-model trước multi-agent

Ngày thiết kế: 30/11/2026 (Asia/Ho_Chi_Minh).

Thực hiện hai lượt **toàn bộ test** theo thứ tự: `gemini-3.5-flash` → `gemini-3.5-flash-lite`. Campaign này **không có stage multi-agent**. Profile multi-agent ép đáp án đã chuẩn bị riêng, chỉ sử dụng ở giai đoạn sau khi có kết quả baseline.

## Dữ liệu và đầu vào

- Dataset: `phunguyendinhkh/VietTravelVQA-v3`, revision `75d72d93f12f40756e5dfa0775236d3d78483fa4`.
- Test: **1.893 câu, 257 ảnh**; 1.285 Original, 430 KG, 178 Graph.
- Mỗi model nhận đúng **ảnh + câu hỏi** qua một lượt sinh đáp án; không gọi Coordinator, Visual Agent, Knowledge, Aggregator hoặc Judge. Binding tên `visual` chỉ chọn model trong config, không chạy prompt Visual Agent.
- Cả hai baseline dùng cùng system instruction yêu cầu đáp án ngắn, ngôn ngữ theo câu hỏi, chọn đáp án khả dĩ nhất khi không chắc, không hỏi bổ sung. Không gửi tên file ảnh, case ID, nhãn nguồn, đáp án tham chiếu hoặc đường đi graph vào prompt.
- Không retrieval hoặc grounding ngoài cho baseline. Không huấn luyện trọng số hoặc chỉnh prompt theo đáp án test.
- Cùng transport JPEG quality 95, cạnh dài tối đa 4.096 pixel, giữ tỷ lệ và không phóng lớn. Resize chỉ áp dụng ảnh gửi provider; canonical hash và ảnh gốc giữ nguyên. Profile benchmark cho phép file gốc tối đa 40 MB/80 MP để đọc đủ ảnh test. Toàn bộ ảnh và ảnh transport được validate trước, hash ảnh được đóng băng cho các stage.

## Model và cấu hình

| Lượt | Profile | Model ID yêu cầu |
| --- | --- | --- |
| 1 | `config/evaluation/viettravel-single-flash.yaml` | `gemini-3.5-flash` |
| 2 | `config/evaluation/viettravel-single-flash-lite.yaml` | `gemini-3.5-flash-lite` |

Tài liệu Google hiện nêu ID Flash 3.5 có thể được tự chuyển sang Flash 3.6. Theo lựa chọn của người dùng, giữ ID 3.5 và lưu riêng `model_used` (ID yêu cầu) và `response_model_version` (giá trị API báo về). Không suy diễn model thực từ ID yêu cầu; nếu API không trả version, báo `not_reported`. [Tài liệu model Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash).

`roles.visual.model` được pin riêng để `GEMINI_MODEL` chung trong `.env` không biến lượt Lite thành Flash. Nếu người vận hành đặt `VISUAL_MODEL/PROVIDER`, effective snapshot thay đổi và cần kiểm tra trước khi tạo job. Khóa API chỉ đọc từ môi trường, không lưu giá trị hoặc hash khóa vào report.

## Pacing, fallback và checkpoint

Policy: `config/evaluation/viettravel-full-pacing.yaml`.

- Tuần tự hóa generation, tối thiểu 30 giây giữa các lần bắt đầu request và nghỉ 20 giây giữa case; áp dụng qua shard và qua model.
- 503 trên khóa chính: chờ tối thiểu 60 giây, dùng `GEMINI_FALLBACK_API_KEY` với **cùng model**. Không đổi model để hoàn tất baseline.
- 504 hoặc lỗi transport tạm thời: tối đa một retry cùng khóa, backoff 30 giây; request retry vẫn qua gate và được tính ngân sách/checkpoint.
- 429: dừng campaign, ghi cooldown. Không chuyển khóa để né quota, không chạy stage tiếp theo khi stage trước còn paused.
- Mỗi stage tối đa 8.000 generation request và 168 giờ runtime được lưu qua resume. Giới hạn này là trần, không phải lượng request cần dùng; tối thiểu thông thường một generation/câu, tổng hai model 3.786 generation trước retry.
- Checkpoint sau mỗi case và mỗi provider event. Resume giữ các case đã thử, kể cả lỗi kỹ thuật; không âm thầm chạy lại để thay đáp án xấu.
- Nếu process bị ngắt giữa một case, checkpoint `active_case_id` yêu cầu kiểm tra trước khi replay. Không xóa lock khi worker còn sống.
- Fingerprint engine/profile/policy/provenance/catalog liên quan được kiểm tra; thay code/config sau khi tạo job cần job so sánh mới.

Với khoảng cách bắt đầu request 30 giây, riêng 1.893 request/model đã cần khoảng **15,8 giờ** tối thiểu theo pacing; thời gian model xử lý, khoảng nghỉ case, download và retry có thể làm lâu hơn. Đây không phải cam kết thời gian hoàn tất.

## Thống kê và cách hiểu điểm

Trường chính để so sánh mới là `raw_final_response_metrics.groups.all_test`: chấm **đúng final_response**, cùng phép chuẩn hóa `reference_agreement` và token F1 hiện có. Không thay đáp án bằng `recognition.name`. Các trường legacy vẫn giữ để đọc report cũ.

- EM/F1 trên mọi case đã xử lý, có lỗi kỹ thuật trong mẫu số; nhóm Original/KG/Graph báo riêng.
- Giữ riêng known-exposed và not-known-exposed theo ledger đóng băng. Có **161/1.893** case trùng ít nhất một dấu hiệu đã quan sát: case, ảnh, nguồn ảnh hoặc thực thể QID; không cộng các cờ vì có giao nhau. Không có cờ không chứng minh không có contamination.
- Model answer `unverified` thành công không bị tính nhầm thành lỗi API. Vẫn ghi riêng model từ chối (`benchmark_refused`) nếu prompt không được tuân thủ.
- Ghi request thực, logical calls, token có usage, latency, lỗi kỹ thuật, khóa primary/fallback và requested/response model version.
- Điểm partial chỉ tính case đã xử lý, không phải điểm toàn test. Reference upstream có phần KG/Graph chưa được chuyên gia duyệt; EM/F1 không phải độ chính xác lịch sử được người duyệt xác nhận.

## Chạy và theo dõi

Từ thư mục `doan_demo`:

```powershell
.\.venv\Scripts\python.exe -m scripts.benchmark_preflight --manifest data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/test.json --output reports/evaluation/viettravel-single-models-20261130-preflight.json
.\.venv\Scripts\python.exe -m scripts.benchmark_campaign create --definition config/evaluation/viettravel-single-model-campaign.yaml
.\.venv\Scripts\python.exe -m scripts.benchmark_campaign run reports/evaluation/campaigns/viettravel-single-models-20261130 --live
```

Sau khi campaign đã được tạo/khởi chạy, chỉ theo dõi, không tạo hoặc chạy một worker thứ hai:

```powershell
.\.venv\Scripts\python.exe -m scripts.benchmark_campaign status reports/evaluation/campaigns/viettravel-single-models-20261130
.\.venv\Scripts\python.exe -m scripts.benchmark_campaign pause reports/evaluation/campaigns/viettravel-single-models-20261130
# Sau khi đã kiểm tra worker cũ dừng và nguyên nhân pause/cooldown:
.\.venv\Scripts\python.exe -m scripts.benchmark_campaign run reports/evaluation/campaigns/viettravel-single-models-20261130 --live --resume
```

`status` cập nhật bảng `comparison.md` và dữ liệu `comparison.json` trong thư mục campaign. Prediction từng case ở `reports/evaluation/jobs/<job_id>/shards/*/predictions.json`; request checkpoint cùng thư mục `predictions.run.json`. Raw reports và ảnh nằm ngoài Git theo `.gitignore` hiện tại.

## Profile ép trả lời cho giai đoạn multi-agent sau

`config/evaluation/viettravel-forced-answer.yaml` bật `benchmark_answer.enabled` và `accuracy.max_clarifications: 0`. Sau luồng kiểm chứng, một lượt cuối sinh đáp án ngắn từ ảnh/câu hỏi và context đã có, dùng chung instruction với baseline.

Đáp án này mang nhãn **unverified**; báo cáo grounded gốc, bằng chứng, claims và phần chưa đủ căn cứ vẫn được giữ trong `judge_report.benchmark_answer`. Không biến suy đoán thành claim đã kiểm chứng. Lỗi upstream hoặc lỗi lượt sinh cuối vẫn là lỗi kỹ thuật. API/Streamlit thông thường giữ hành vi cũ vì feature mặc định tắt và còn yêu cầu `RunService(benchmark=True)`.

## Khôi phục lỗi ghi checkpoint trên Windows ngày 30/11/2026

Worker đầu tiên dừng vì `PermissionError: [WinError 5] Access is denied` khi thay thế nguyên tử file `shards/0001/predictions.run.json`. Log xác nhận thao tác ghi file bị từ chối; chưa xác định tiến trình nào giữ file, cũng chưa có bằng chứng sleep là nguyên nhân. Lúc dừng, `predictions.json` đã lưu 36 câu nhưng checkpoint mới xác nhận 35 câu và còn `active_case_id=VN_000183_q1`. `state.json` cấp job chỉ tổng hợp sau shard nên khi đó còn hiển thị 20 câu.

Đã sửa `scripts.evaluate.save` để retry **thao tác thay file**, tối đa 9 lần, tổng backoff 4,55 giây; không retry model khi ghi file lỗi. Giữ cơ chế atomic replace và file đích cũ cho tới khi ghi thành công. Nếu hết retry, file JSON tạm hoàn chỉnh được giữ lại để điều tra và worker vẫn báo lỗi. Lỗi IO khác không retry. Toàn bộ **626 test đạt**, gồm test giả lập file bị giữ tạm thời, từ chối truy cập kéo dài và ghi checkpoint sau khi đã nhận đáp án mà không gọi model lặp lại.

Trước khi resume đã xác nhận worker cũ không còn chạy; sao lưu job, campaign, predictions, checkpoint và mã nguồn cũ. Đối chiếu hash manifest/config/ảnh, danh sách case, request kết thúc thành công và mốc thời gian call của câu thứ 36. Chỉ sửa checkpoint để xác nhận kết quả đã tồn tại, không đổi prediction và không phát sinh generation trong bước sửa. Bản vá chỉ đổi IO; engine hash mới của cả Flash và Flash-Lite được ghi nhận trong `engine_maintenance_history`, cùng hash cũ và patch. Đây là bảo trì có lưu vết; guard fingerprint vẫn hoạt động, không tự chấp nhận các thay đổi engine khác.

Audit đầy đủ nằm trong `reports/evaluation/campaigns/viettravel-single-models-20261130/recoveries/20261130-checkpoint-permission/`: bản sao trước sửa, `io-fix.patch`, `before.json`, `repair-plan.json`, `recovery.json` và script khôi phục một lần. Test suite: `reports/evaluation/checkpoint-recovery-offline.xml`. Các file raw này nằm ngoài Git.

Trước khi resume: Flash **36/1.893**, **40 generation requests**, **53.880 token được báo cáo**, **0 câu lỗi kỹ thuật**. Bốn request lỗi đã được phục hồi gồm ba lỗi transport/không có mã HTTP và một 503; 24 request sử dụng fallback. EM **13,89%**, token F1 **41,86%** chỉ là điểm tạm trên 36 câu đã xử lý. Model thực tế API báo về là `gemini-3.6-flash`, ID yêu cầu vẫn là `gemini-3.5-flash`. Flash-Lite chưa bắt đầu; multi-agent vẫn chưa chạy.

Campaign đã được resume bằng `--live --resume`, theo đúng thứ tự Flash rồi Flash-Lite. Log của lượt khởi động lại là `worker.resume-20261130.stdout.log` và `worker.resume-20261130.stderr.log` trong thư mục campaign; log `worker.stdout.log`/`worker.stderr.log` cũ được giữ để điều tra. Dùng lệnh `status` ở trên để cập nhật `comparison.md`; bảng không tự refresh theo từng dòng log. Máy sleep sẽ tạm ngừng worker local và request đang chờ có thể timeout; các kết quả đã lưu vẫn còn. Để chạy liên tục, cắm điện và tắt Sleep; có thể chỉ tắt màn hình.
