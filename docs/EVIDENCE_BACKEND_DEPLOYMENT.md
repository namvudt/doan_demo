# Backend evidence: hợp đồng API và triển khai local

Backend tích hợp tính năng từ `feat/evidence-accuracy-ux` tại commit
`7e4bc8988853e54ff43fbcf79bffc46e83ea360a`, giữ phần catalog đang phát triển trên
workspace `fe`. Đây là bản kết hợp tính năng, không phải thay toàn bộ workspace
bằng nhánh feature.

## Những phiên bản cần phân biệt

- `/api/v1` là tiền tố hợp đồng HTTP và được giữ ổn định.
- `openapi.json` có `info.version=1.1.0` cho bản tích hợp này.
- `result_schema_version=2` là cấu trúc kết quả evidence; kết quả cũ được đọc
  theo version 1 với các trường bằng chứng rỗng/mặc định.
- Header `X-Backend-Build` nhận diện image đang phục vụ request. Nhãn build cần
  khớp bản vừa đóng gói; chỉ nhìn tiền tố `/api/v1` không xác định được image cũ/mới.
- API và worker cùng dùng profile `config/hanoi-evidence.yaml`, workflow
  `evidence-v2`. Stack local tiếp tục dùng `API_MODEL_MODE=demo`.

## Đối chiếu tính năng với API

| Tính năng backend | API/hợp đồng được công bố |
| --- | --- |
| Gợi ý địa điểm có provenance, vùng chú ý | `POST /api/v1/runs`: `location_hint`, `focus_box` |
| Nhận diện và bằng chứng theo nhận định | `GET /api/v1/runs/{id}/result`, `GET …/{id}/evidence` |
| Ảnh crop thuộc run/người sở hữu | `GET …/{id}/regions/{region_id}/image` |
| Đọc yêu cầu bổ sung | `GET …/{id}/clarification` |
| Tiếp tục có revision và idempotency | `POST …/{id}/clarification` |
| Chờ người dùng thay vì tiếp tục chạy | `execution_status=awaiting_input`, `run_kind=clarification` |
| Hồi phục kết nối và quan sát | SSE, event history, steps, metrics, retry, Judge-only review |
| Catalog, ảnh, tọa độ đã lưu | 6 operations catalog public/operations được giữ nguyên |

Nhánh feature có 37 OpenAPI operations. Phần catalog bổ sung 6 operations; bản
tích hợp có 43 operations. Đây là số cặp method/path, không phải số request
trong Postman hoặc số ca kiểm thử. Bộ Postman tích hợp có 46 request.

Phạm vi 43 operations bao phủ runtime, session, run, evidence, nhận diện,
clarification và catalog đã hiện thực. Nhập/xuất bản nguồn và đánh giá gold
offline vẫn là công cụ vận hành CLI (`scripts/ingest_source.py`,
`scripts/evaluate.py`); kết quả này không hàm ý đã có REST API hoặc giao diện
biên tập cho chúng, hay đã hoàn thiện toàn bộ nghiệp vụ trong ERD.

Frontend khai báo các trường mới trong schema Zod, giữ strict validation và
đọc được phản hồi cũ. Màn hình kết quả hiển thị nhận diện, mức tự động kiểm tra,
nhận định và bằng chứng, vùng ảnh được tải có authentication. Trạng thái
`awaiting_input` kết thúc một đoạn polling/SSE và mở biểu mẫu bổ sung; nó không
được coi là tác vụ thành công hoặc thất bại. Gửi bổ sung cần thao tác người dùng,
revision và `Idempotency-Key`; các điều kiện đồng ý gọi AI live vẫn áp dụng.

## Database và bảo toàn dữ liệu

Hai revision `0005_heritage_catalog` và `0005_input_context` cùng nối tiếp
`0004_review_runs`. Revision `0006_merge_evidence_catalog` giữ nguyên cả hai
nhánh và tạo một head duy nhất. Không đổi ID migration đã áp dụng hoặc reset DB.

Bản sao PostgreSQL và assets trước triển khai nằm trong thư mục Git bỏ qua:
`.api-demo/backups/20261116-before-evidence/`. Baseline main stack trước nâng cấp:
38 run, 27 asset, 8 di tích (7 công bố và 1 nháp). Cần so sánh baseline trước khi
chạy các ca regression mới; kiểm thử có thể thêm run/asset của các phiên QA riêng.

Rollback sau head `0006_merge_evidence_catalog` cần xét cả image và schema. Image
cũ chỉ biết migration catalog sẽ không đọc được revision mới; chỉ đổi tag image
không đủ để khôi phục dịch vụ. Giữ tag `before-evidence-20261116` và snapshot trước
nâng cấp. Khi cần phục hồi, ưu tiên restore snapshot vào DB/volume mới rồi kiểm
tra với image tương thích trước khi chuyển traffic; không thử hạ schema trên
volume dữ liệu đang dùng.

## Kiểm chứng triển khai

Lệnh kiểm tra image đang chạy, từ thư mục gốc repository:

```powershell
.\.venv\Scripts\python.exe -m scripts.evidence_deployment_check --expected-build "<nhãn build vừa deploy>"
```

Công cụ từ chối origin ngoài loopback và dừng trước khi tạo dữ liệu nếu backend
không ở demo mode. Công cụ đối chiếu OpenAPI đang chạy với route manifest của
nhánh feature và source đã hợp nhất, kiểm tra DTO thực, ảnh catalog và crop,
ownership, idempotency, SSE cursor, export, retry/review và parent bất biến.
Các phiên QA được thu hồi sau khi chạy. Report chỉ lưu tên kiểm tra, status và
metadata an toàn, không ghi bearer token hoặc response body, mặc định tại
`.api-demo/reports/evidence-deployment.json`.

Kiểm thử trình duyệt riêng:

```powershell
Set-Location frontend
$env:RUN_EVIDENCE_API = "1"
npm run test:e2e
Remove-Item Env:RUN_EVIDENCE_API
```

Suite dùng frontend API mode và Docker backend local. Nó kiểm tra:

1. Phiên khách thật → tạo run demo qua HTTP → React đọc kết quả evidence-v2,
   nhận diện và ảnh crop có kiểm tra quyền.
2. Tình huống UI **được gắn nhãn mô phỏng** về pending clarification, dựa trên
   asset/run thật: dừng polling/SSE, không tự gửi khi chỉnh form, gửi có revision
   và idempotency, rồi điều hướng tới run con. Việc trả response pending/child
   trong ca này được mock; không được tính là chứng minh transition clarification
   thành công trên Docker. Transition thật có kiểm thử backend riêng.

Default demo provider thường trả lời trực tiếp. Deployment checker báo rõ nếu
chỉ kiểm tra được guard `clarification_not_pending` ở Docker; không thêm cơ chế
giả lập clarification vào production API chỉ để làm test qua.

## Giới hạn của kết quả

Route tồn tại và DTO hợp lệ chưa chứng minh chất lượng nhận diện/lịch sử. Demo
không nhận diện thật và không gọi model trả phí. Nguồn catalog chưa lập chỉ mục
RAG; nhận diện, nguồn JSONL và catalog vẫn cần dữ liệu được biên tập, ánh xạ ID
và đánh giá bằng người duyệt trước khi công bố độ chính xác.

Operations token không được gửi ra browser. Main local không cấu hình token này;
positive writes của operations phải được kiểm thử trong môi trường test có token
riêng, không coi response 503 của server chưa bật operations là kiểm thử ghi thành công.

## Kết quả quan sát ngày 16/11/2026

Main API `http://127.0.0.1:8001` và proxy frontend ở cổng 5173 trả cùng header
`X-Backend-Build: evidence-7e4bc8988853-catalog-d1ff9bfe55f0`. API và worker chạy
cùng image; 59 tệp runtime trong container API đã được đối chiếu SHA256 với
manifest build. Capabilities báo `accuracy.enabled=true`, workflow `evidence-v2`,
model mode `demo` và catalog khả dụng. Config hash:
`ef598e662bc5ddaa340bc3f9cd8468f68e3a203777b7402eb647052696f1f03b`.

Trước regression, DB đã ở head `0006_merge_evidence_catalog`; 38 run cũ (đối
chiếu hash kết quả), 27 asset và 8 di tích đều được giữ nguyên. Không còn schema
test `api_test_*` sau các lượt kiểm tra PostgreSQL riêng.

| Kiểm tra | Kết quả |
| --- | --- |
| Backend offline | 258/258 passed |
| PostgreSQL trong schema test riêng | 65 passed; thêm lượt kiểm tra cuối 15 catalog + 5 merge đạt |
| HTTP contract trên server test riêng | 99/99 cases; phủ 43/43 operations |
| Route manifest của image đang chạy | 43 operations, khớp source hợp nhất và đủ 37 feature + 6 catalog |
| HTTP smoke trên Docker main | 42/42 cases; không gọi provider ngoài demo |
| Catalog/ảnh main | 7 công bố, đủ 7 ảnh decode được |
| Kết quả evidence main | Schema 2; 2 evidence, 1 crop PNG, 1 claim, 6 model attempts đều demo |
| Evidence React E2E | 2 passed (13,3 s); gồm 1 case Docker thật và 1 pending fixture đã gắn nhãn |
| Catalog React E2E | 3 passed (16,6 s) |
| API demo React E2E | 2 passed (23,6 s) |
| Preview React E2E | 7 passed (33,3 s), gồm mobile |
| Frontend unit và static/build | 53 passed; typecheck, lint và build đạt |
| Dependency production | `npm audit --omit=dev`: 0 vulnerabilities |

HTTP smoke xác nhận ownership, idempotency, lỗi region không tồn tại,
SSE cursor, export, retry, review và kết quả parent bất biến. Default demo trả
`answer_status=answered`, `recognition.status=unrecognized`; không suy ra nhận
diện đúng từ các model mock. Endpoint clarification trả trạng thái không có yêu
cầu chờ và từ chối POST tương ứng bằng 409. Transition pending thành công được
kiểm tra riêng ở backend; ca UI fixture không thay thế bằng chứng đó.

Ảnh chụp kiểm thử:

- [Kết quả evidence từ Docker thật](../frontend/artifacts/screenshots/evidence-api/real-demo-evidence.png).
- [Biểu mẫu pending: tình huống UI mô phỏng](../frontend/artifacts/screenshots/evidence-api/pending-clarification-ui-fixture.png).

Ảnh evidence thật đã được chụp lại sau khi đóng toast và cuộn về đầu trang,
giữ bằng chứng/crop mở; kiểm thử riêng ca này đạt lại 1/1 (8,3 s).
Playwright đã dừng server QA 5174 sau lượt cuối, giữ nguyên các dev server
người dùng ở cổng 5173 và 5175.
