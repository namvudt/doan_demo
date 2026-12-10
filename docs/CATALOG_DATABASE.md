# Catalog di sản lưu trong cơ sở dữ liệu

Catalog dùng chung đã được đưa vào backend để chế độ API có thể đọc danh sách,
chi tiết, ảnh và tọa độ từ cơ sở dữ liệu. Bản ghi của UI Preview vẫn là bộ dữ liệu
độc lập trong trình duyệt; lỗi API không chuyển ứng dụng sang dữ liệu Preview.

## Mô hình dữ liệu và giới hạn

Migration `0005_heritage_catalog`, nối tiếp `0004_review_runs`, bổ sung:

| Bảng | Nội dung |
| --- | --- |
| `heritage_sites` | ID, tên, slug, địa phương, phân loại, mô tả, trạng thái công bố, phiên bản |
| `heritage_site_information` | Thông tin lịch sử/văn hóa, tọa độ và mức xác minh |
| `heritage_site_media` | Metadata ảnh và tên tệp ảnh local |
| `heritage_content_sources` | Liên kết tham khảo, ghi chú và trạng thái xác minh |

API đọc công khai chỉ trả bản ghi `published`. Tọa độ phải có đủ latitude và
longitude, trong khoảng hợp lệ. Nhãn `verified` yêu cầu bản ghi không phải minh
họa, ghi chú đối chiếu và nguồn đính kèm đã được xác minh. Quy tắc này kiểm tra
metadata do người vận hành nhập; nó không tự xác minh tính chính xác ngoài đời.

Bộ seed ở [samples/catalog/heritages.json](../samples/catalog/heritages.json) có
8 bản ghi, gồm 7 công bố và 1 bản nháp. ID dạng `preview-heritage-…` được giữ để
link ổn định; trong chế độ API, dữ liệu được đọc từ DB. Nội dung, tọa độ và ảnh
seed vẫn được gắn nhãn minh họa/chưa xác minh. Metadata nguồn có
`index_status=not_indexed`: seed không tải nguồn, không lập chỉ mục RAG và không
biến liên kết tham khảo thành bằng chứng AI.

Ảnh catalog được phục vụ từ `API_CATALOG_MEDIA_DIR` bằng tên tệp giới hạn
JPEG/PNG/WebP. API không nhận đường dẫn tùy ý hoặc tự tải ảnh từ URL ngoài.
Metadata nằm trong PostgreSQL; tệp ảnh được triển khai cùng ứng dụng. Dữ liệu
upload của người dùng vẫn nằm trong volume assets và có kiểm tra quyền sở hữu.

## Hợp đồng API

| Endpoint | Quyền và hành vi |
| --- | --- |
| `GET /api/v1/heritages` | Công khai; danh sách `published`, phân trang và lọc |
| `GET /api/v1/heritages/{id}` | Công khai; chi tiết `published` |
| `GET /api/v1/heritages/{id}/media/{media_id}/content` | Công khai; ảnh của bản ghi `published` |
| `POST /api/v1/heritages/{id}/media/{media_id}/assets` | Phiên khách; sao chép ảnh catalog thành asset thuộc phiên |
| `POST /api/v1/operations/heritages` | Operations bearer; tạo bản ghi |
| `PUT /api/v1/operations/heritages/{id}` | Operations bearer; thay thế bản ghi với `version` hiện tại |

Danh sách nhận `q`, `province`, `category`, `has_location`, `limit` (mặc định
100, tối đa 500), `offset`; trả `{items,total,limit,offset,has_more}`. Các ID là
chuỗi ổn định, không giả định UUID. Frontend chỉ bật catalog khi capabilities có
`features.heritage_catalog=true`.

Ghi đè yêu cầu `version`; thiếu phiên bản trả 428, phiên bản cũ trả 409 để tránh
làm mất chỉnh sửa. Operations token thuộc cấu hình server, không đưa vào
frontend. Phiên khách không có quyền quản trị. Demo local không bật operations
token; nhập seed bằng công cụ server. Chức năng quản trị Preview không đại diện
cho CRUD backend.

Bridge ảnh chỉ tạo asset thuộc người dùng hiện tại, không tạo run AI. Người dùng
cần chủ động gửi câu hỏi để chạy model. Quyền asset và lịch sử run hiện có vẫn
được giữ riêng cho từng phiên.

## Triển khai local và bảo toàn dữ liệu

Stack `doan-fe` dùng chung một PostgreSQL cho catalog, tài khoản, hội thoại và
run. Nginx phục vụ giao diện và API ở `http://127.0.0.1:5173`. Hai volume
`doan-fe_postgres_data` và `doan-fe_asset_data` giữ dữ liệu qua việc thay
container. Alembic migrate schema khi API khởi động.

```powershell
docker compose up -d --build --wait
docker compose exec -T api python -m scripts.seed_catalog
```

Job seed chạy `python -m scripts.seed_catalog`, kiểm tra schema/tệp ảnh, migrate
DB và nhập bản ghi mà không khởi động model. Chạy lại mặc định chỉ bỏ qua ID đã
tồn tại. Chỉ truyền `--replace` sau khi chủ động quyết định thay nội dung hiện
có; chế độ này không dành cho startup tự động. `--dry-run` kiểm tra schema và
tệp ảnh mà không kết nối DB.

`docker compose down` giữ named volumes. Sao lưu cả dump PostgreSQL và tệp ảnh
trước khi di chuyển dữ liệu. Lưu chúng trong `.api-demo/backups/` để Git bỏ qua.

### Lịch sử triển khai tháng 11/2026

Trong lần triển khai ngày 15–16/11/2026, cả DB demo và DB live-test đã được migrate
và seed. Chạy seed lần hai ở mỗi DB trả `created=0, updated=0, skipped=8`. Main
stack được tạo lại cả API/worker/PostgreSQL; JSON catalog trước/sau giống nhau,
34 run cũ của demo và 1 run cũ của live-test được giữ. Đây là số run trước các
lượt regression tiếp theo, không phải tổng hiện tại.

Sau xác minh, stack live-test đã được dừng bằng Compose `down --remove-orphans`
không có `-v`: xóa 3 container và network của stack thử nghiệm; 4 named volumes
của hai stack vẫn còn. Main stack còn 3 container phục vụ local. Không chạy
global prune cho image, build cache hay volume. Các dịch vụ có log rotation
giới hạn 10 MB × 3 tệp.

## Kiểm thử

Kiểm thử backend dùng SQLite tạm và chặn mạng ngoài, không gọi model:

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_catalog.py
```

Kiểm thử trình duyệt riêng dùng backend Docker local đã migrate/seed:

```powershell
Set-Location frontend
$env:RUN_CATALOG_API = "1"
npm run test:e2e
Remove-Item Env:RUN_CATALOG_API
```

Suite catalog chặn request ngoài localhost và chặn tạo run AI. Nó kiểm tra dữ
liệu API thật, ảnh decode được, chi tiết/bản đồ dùng cùng ID và bộ lọc giữ trạng
thái khi reload. Nền bản đồ dùng sơ đồ offline trong suite này; kết quả không
đo độ trễ mạng của Mapbox hoặc chất lượng dữ liệu địa lý.

## Kết quả kiểm tra ngày 15–16/11/2026

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Backend offline | 167 passed trong suite đầy đủ; thêm 8/8 kiểm thử CLI seed đạt sau đó |
| `pytest tests/test_catalog.py` | 15 passed; SQLite tạm, mạng ngoài bị chặn |
| Frontend unit | 46 passed |
| Typecheck, ESLint, Ruff, build | Đạt |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Catalog E2E `RUN_CATALOG_API=1` | 3 passed; API Docker PostgreSQL thật |
| Tăng cường kiểm tra ảnh catalog | 1 passed sau khi thêm decode và opacity ≥0,9 cho cả 7 ảnh |
| API demo E2E `RUN_API_INTEGRATION=1` | 2 passed (23,7 s); workflow demo, ownership, retry/review và export |
| Preview E2E mặc định | 7 passed (33,4 s), gồm viewport mobile |
| Ảnh backend public | 7/7 ảnh ở mỗi DB decode được trước khi archive live-test |
| Seed lặp lại | Cả hai DB bỏ qua 8 ID hiện có, không tạo trùng/ghi đè |
| Recreate main stack | Catalog giữ nguyên, lịch sử run cũ được bảo toàn |

Browser đã kiểm tra catalog → chi tiết → bản đồ giữ cùng ID, tìm kiếm/lọc/reload
giữ dữ liệu API, và hồ sơ → đăng nhập khách → ảnh thuộc phiên được gắn vào ô hỏi
đáp → bỏ ảnh. Cầu nối ảnh không gửi run AI. Tất cả ảnh thẻ catalog được cuộn vào
viewport, decode và chờ hoàn tất hiển thị trước khi chụp.

Ảnh chụp desktop đã được xem lại trực tiếp:

- [Catalog: đủ 7 ảnh từ API](../frontend/artifacts/screenshots/catalog-api/catalog-desktop.png).
- [Bản đồ: chọn Văn Miếu cùng ID](../frontend/artifacts/screenshots/catalog-api/map-selected-desktop.png).

Không gọi model trả phí trong lần triển khai và kiểm thử catalog này. Dữ liệu
minh họa được lưu bền vững vẫn cần biên tập và kiểm chứng trước sử dụng thực tế.
Playwright tự dừng server kiểm thử 5174 sau lượt cuối; các dev server người
dùng ở 5173 và 5175 vẫn lắng nghe.
