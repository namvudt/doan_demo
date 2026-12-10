# Backend sản phẩm: dữ liệu, tài khoản và phục hồi tác vụ

Bản cập nhật tiếp nối backend evidence-v2 và catalog. Phần này giữ guest API,
run cũ, ảnh và dữ liệu minh họa đã triển khai; các migration mới nối tiếp
`0006_merge_evidence_catalog` bằng `0007_accounts_product`,
`0008_content_platform` và `0009_runtime_state`.

## Các nhóm đã triển khai

| Nhóm | Hành vi backend |
| --- | --- |
| Nghiệm thu AI thật | Runner HTTP yêu cầu `--live`, loopback và giới hạn attempts server; xuất prediction/hash/latency, chờ người dùng duyệt độ đúng |
| Catalog và entity | Liên kết di tích với canonical entity/quần thể–thành phần; `heritage_id` được đưa vào context có provenance, không tự trở thành bằng chứng nhận diện ảnh |
| Nguồn và ảnh | Nguồn/version có draft → review → publish/withdraw, revision conflict và audit; upload/thay/xóa ảnh catalog có kiểm tra nội dung/quyền và đường dẫn |
| Hiệu năng | Cache truy xuất công khai dùng chung, TTL/bounded payload và invalidation theo nguồn/config; báo cáo p50/p95 queue/node/total |
| Vòng đời dữ liệu | Owner ẩn run, kiểm tra lineage, retention dry-run/apply, dọn guest hết hạn/asset không còn tham chiếu và bảo vệ chủ tài khoản |
| Tài khoản và hội thoại | Scrypt password, opaque access/refresh sessions có rotation, role user/editor/admin, conversation/turn/message/memory tùy chọn và favorites theo heritage_id |
| Câu hỏi nhiều ý | Giữ phần kiến trúc/lịch sử có thể xử lý, nêu rõ phần phiên đọc Hán–Nôm chưa hỗ trợ và dùng `partial` khi thích hợp |
| Phục hồi | Checkpoint theo node, ràng buộc input/config/build/nguồn, retry phần chưa hoàn tất trong ngân sách ban đầu, lease fencing trước gọi model |

Đây là API và backend quản trị, không tự hoàn thiện toàn bộ giao diện CMS.
Nguồn có thể được quản lý bằng account editor/admin hoặc token operations trên
server; token operations không gửi cho browser. Luồng guest vẫn được giữ riêng.
Latency của vài ca smoke chỉ mô tả các lượt đó, chưa đại diện benchmark tải
thực tế hoặc cam kết p95. Child clarification thật được tính cùng ngân sách và
latency, còn prediction chấm gold chỉ gắn với đúng input của manifest.

## Danh tính và quyền sở hữu

Đăng ký công khai chỉ tạo vai trò `user`, không nhận role tùy ý từ body.
Mỗi tài khoản có owner ổn định để các phiên đăng nhập khác nhau đọc cùng run,
hội thoại và yêu thích; access/refresh token của từng thiết bị được băm riêng.
Refresh xoay cả token, token cũ không còn dùng được. Đăng xuất tài khoản chỉ
thu hồi phiên thiết bị đó; guest logout giữ hành vi hủy run của guest hiện tại.

Role được kiểm tra từ DB phía server. Thay role/disable có kiểm soát operations
và audit. Token/password/secret server không được lưu vào localStorage, URL,
ảnh chụp hoặc report QA. Frontend giữ access/refresh trong bộ nhớ tab; reload
trình duyệt cần đăng nhập lại, còn dữ liệu account vẫn ở backend.

Favorites di tích không dùng lại bookmark run. Conversation là tài nguyên sản
phẩm, tách biệt ancestry retry/review/clarification. Memory mặc định cần opt-in,
giới hạn 8 tin nhắn/4.000 ký tự và có nhãn ngữ cảnh chưa xác minh. Quên memory
áp dụng cho những lượt tạo sau đó; lịch sử tin nhắn vẫn còn. Các snapshot của
run đã được nhận vào queue không bị sửa âm thầm khi memory thay đổi.

## Tư liệu và dữ liệu thật

Metadata liên kết nguồn trong catalog tiếp tục tách khỏi nội dung được nhập và
duyệt để truy xuất. Tên di tích được chọn, tên sample và lời người dùng là gợi
ý có provenance. Chúng không chứng minh ảnh đã được nhận diện đúng hoặc lịch
sử đã được xác thực.

Các version nội dung được giữ để trích dẫn có hash/nguồn gốc. Publish/withdraw
hoặc thay entity binding làm thay revision cache; không sử dụng lại kết quả
cache với revision đã cũ. Các ảnh bundled giữ nguyên; ảnh editor upload dùng
thư mục ghi riêng và không cho phép đường dẫn do người dùng tự chỉ định.

Các ca ghi/duyệt/xuất bản nguồn trong regression dùng dữ liệu tổng hợp trên DB
test riêng. Không xuất bản tư liệu tổng hợp thành dữ liệu lịch sử thật của main.

## Xóa, retention và checkpoint

`DELETE /runs/{id}` ẩn run thuộc owner ngay lập tức. Run đang hoạt động phải
được hủy trước. Parent còn descendant chưa xóa trả `409 run_has_children`;
người dùng xóa từ leaf lên để không làm hỏng một child đã được nhận vào queue.
Purge giữ parent mà các descendant còn cần và giữ asset còn được tham chiếu.

Lệnh kế hoạch mặc định không xóa:

```powershell
docker compose exec -T api python -m scripts.purge_data
```

Chỉ dùng `--apply` sau khi xem kế hoạch và có bản sao phù hợp. Account owner,
run đang hoạt động, ảnh được giữ tham chiếu và dữ liệu còn trong grace period
được bảo vệ. File orphan chỉ được dọn trong vùng assets và sau grace period.
Cleanup định kỳ có cấu hình riêng; không dùng Docker volume prune để dọn dữ liệu.

Checkpoint riêng tư không phải evidence công khai. Chỉ replay node hoàn tất có
input/config/build/source revision đúng; một source bị withdraw sẽ làm snapshot
cũ không còn khớp. Attempts đã ghi vẫn tính vào ngân sách và thời gian đã trôi
không được reset sau crash. Một request provider đang bay khi worker chết có
thể đã tính phí; không hứa exactly-once với dịch vụ bên ngoài.

Mandatory attempt-start được ghi dưới khóa run và kiểm tra worker token, trạng
thái, cancellation/deletion và lease trước khi phát request model. Worker mất
lease không được nhận attempt mới hoặc ghi đè completion của chủ lease mới.

## Bộ ca người dùng duyệt

Người dùng đã chọn tự duyệt bộ ca được xuất. Công cụ tạo bộ blind gồm bốn ảnh,
32 ca dự thảo, image hashes và template judgment; không tự gắn tên người duyệt
hoặc nhận dự đoán model làm gold. Xem [QUALITY_ACCEPTANCE.md](QUALITY_ACCEPTANCE.md)
cho cách xuất, hoàn tất gold, chạy live có trần và chấm đúng/sai bằng con người.

Tập draft, các nhãn correctness còn trống và quyền ảnh chưa kiểm tra vẫn là phần
chờ người dùng hoàn tất. Không công bố accuracy từ demo hoặc trước khi duyệt.

## Kiểm thử UI/API sản phẩm

Suite chỉ chạy khi chọn tường minh và xác nhận backend là demo:

```powershell
Set-Location frontend
$env:RUN_PRODUCT_API = "1"
npm run test:e2e
Remove-Item Env:RUN_PRODUCT_API
```

Hai ca dùng Docker thật: đăng ký → refresh → yêu thích → tạo hội thoại nhưng
không tự gọi AI → logout/login và dữ liệu còn; guest tạo hội thoại có opt-in →
chọn ảnh → chủ động gửi một run demo → đọc lịch sử → quên memory nhưng giữ
lịch sử. Tất cả request ngoài loopback bị chặn; POST tạo model chỉ được cho qua
ở bước gửi câu hỏi tường minh. Không mock product response hoặc trạng thái DB.

Trace có thể chứa bearer request nên suite tắt trace. Report cleanup chỉ lưu ID
tài khoản QA trong `.api-demo/reports/product-e2e-accounts.jsonl`, không lưu
response body hoặc credential. Các phiên QA được thu hồi; operator có thể
disable đúng những account ID QA đã ghi sau kiểm tra, giữ audit/lịch sử.

## Kết quả triển khai

HTTP contract trên backend demo và DB test riêng đã đạt **165/165 ca**, phủ
**81/81 operations**, không thiếu operation. Báo cáo
`.api-demo/product-http-contract/results.json` ghi `paid_model_calls=0`; các
nguồn và recovery fixture trong bài test là dữ liệu tổng hợp, không phải gold
lịch sử. Postman được xuất thành 81 operations/84 requests; chưa chạy
collection bằng Postman Desktop.

Main Docker tại `http://127.0.0.1:8001` đã healthy ở build
`product-20261116-4a2f804ba27f`, migration head `0009_runtime_state`.
Bản cuối sau sửa backoff đã đạt **359 backend tests**. Bộ tích hợp database
trước đó đã đạt **94 ca trên PostgreSQL thật**; sửa backoff không đổi schema
hoặc logic SQL. Frontend đạt **60 unit tests**, typecheck/lint/build; audit
production dependency có **0 vulnerabilities**.
Kiểm tra backup/restore riêng xác nhận **49 run, 35 asset, 8 di tích** và các
hash được giữ đúng; restore không ghi đè dữ liệu main đang chạy.

UI được chạy tuần tự trên cổng QA `5174`, nối backend main qua proxy; giữ
nguyên các server có sẵn trên `5173`/`5175`:

| Suite | Kết quả |
| --- | --- |
| Product | 2/2: đăng ký/refresh/logout/login, yêu thích còn sau đăng nhập lại, chọn hội thoại đã lưu, gửi run tường minh và quên memory |
| Evidence | 2/2: ảnh/evidence/crop thật; ca UI pending được ghi rõ là fixture |
| Catalog | 3/3: catalog/detail/map cùng identity, filter/reload và đưa ảnh vào composer không tự gọi model |
| API demo | 2/2: sample/upload, owner scope, evidence/feedback/export/retry/review và xóa credential khỏi bộ nhớ sau reload |
| Preview | 7/7: đăng nhập, CRUD, guard, ảnh cục bộ, filter/map và viewport mobile |

Tổng **16/16 ca UI đạt** ở lượt kiểm tra cuối của từng suite trên build
`product-20261116-7f1b77dd55f9`; bản cuối chỉ đổi gateway retry và đã đối chiếu
76 file runtime của API/worker với manifest. API demo từng
vướng assertion dùng câu mô tả profile cũ; assertion đã đổi sang heading và
vai trò guest hiện tại, sau đó cả suite đạt. Trace của suite bearer đã tắt và
trace của lượt thất bại đã xóa. Ca pending UI không chứng minh model thật đã
tự yêu cầu clarification.

Ảnh kiểm tra sản phẩm: [yêu thích tài khoản](../frontend/artifacts/screenshots/product-api/account-favorites.png),
[lịch sử hội thoại](../frontend/artifacts/screenshots/product-api/conversation-history.png).
Các ảnh chụp này có thể chia sẻ và hiện là file chưa được Git theo dõi; chúng
không chứa credential. Report, backup và bộ ca duyệt trong `.api-demo` được
Git bỏ qua.

Lượt live đầu trong `.api-demo/reports/live-product-20261116` đã quan sát được
parent tự chuyển sang pending clarification sau **67,374 giây / 5 attempts**.
Child dùng thêm **2 attempts**, rồi thất bại vì provider trả **HTTP 429**;
đây không phải bằng chứng một clarification live đã thành công. Summary và
prediction gốc được giữ, lượt này dùng **7 attempts**.

Sau sửa retry, runner chọn đúng `case-009`, không chạy lại ảnh đã tính phí.
Provider vẫn trả **429** và Gemini RetryInfo yêu cầu chờ **46.515 giây**
(khoảng 12 giờ 55 phút). Thời gian đó vượt trần chờ 60 giây nên gateway dừng
sau một attempt. Báo cáo `.api-demo/reports/live-product-20261116-case009`
giữ cả chi phí attempt, latency của run lỗi và diagnostics đã lọc; không lưu
body lỗi provider. Tổng hai đợt là **8 attempts trong trần 36**, không gọi thêm.
Đợt live chưa đạt nghiệm thu đầy đủ; giới hạn provider cần hết hiệu lực trước
khi thử tiếp. Bộ 40 ca retry và regression liên quan 116 ca đã đạt offline.

`.api-demo/deployments/20261116-product/live-acceptance-index.json` liên kết
các báo cáo gốc. Các con số p50/p95 từ tập nhỏ này không phải benchmark tải
thực tế. Không có tuyên bố clarification live đã thành công hoặc độ đúng lịch
sử đã được nghiệm thu.

Sau kiểm thử, stack live được dừng và giữ nguyên volume; main demo tiếp tục
chạy với ba container healthy. Bốn volume database/assets của main và live
đều còn. Đối chiếu cuối giữ nguyên toàn bộ 49 run/35 asset/8 di tích cũ trên
main và 1 run/1 asset/8 di tích cũ trên live. Purge dry-run không tìm thấy run,
asset hoặc guest hết hạn cần dọn; chưa áp dụng xóa hàng loạt dữ liệu.

Hai tài khoản `product-ui-qa` trong manifest đã được disable; cả bốn phiên
thiết bị đã bị thu hồi, không còn phiên hoạt động. Tài khoản RBAC smoke riêng
cũng đã được disable. Dữ liệu lịch sử và audit vẫn được giữ để đối chiếu.

Tổng hợp: `.api-demo/deployments/20261116-product/final-verification.json`.
JUnit cuối: `.api-demo/deployments/20261116-product/backend-tests-final.xml`.
Bộ người dùng duyệt: `.api-demo/review-packs/review-20261116/REVIEW.md` và
`blind/manifest.json` cùng bốn ảnh trong `blind/images/`.

Các kết quả kỹ thuật không thay thế phần người dùng duyệt độ đúng của gold.
