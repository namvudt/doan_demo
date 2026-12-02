# Chạy Âm Sắc Việt với backend demo

## Backend

Chạy từ thư mục gốc của worktree. Project Compose có cơ sở dữ liệu và worker riêng.

```powershell
$demo = @('-p', 'heritage-ui-polish-review', '-f', 'frontend/docker/compose.demo.yaml')
docker compose @demo pull db
docker compose @demo build api
docker compose @demo up -d --no-build --pull never --wait
docker compose @demo exec -T api python -m scripts.seed_catalog
docker compose @demo exec -T api python -m scripts.seed_demo_accounts
Invoke-RestMethod http://127.0.0.1:8001/health/ready
```

Thông tin đăng nhập của hai tài khoản mẫu có trong [Tài khoản kiểm thử](docs/DEMO_ACCOUNTS.md).

Để thử thêm hồ sơ Hà Nội, chạy trình lấy danh mục từ `dev` trong cùng container. Bước này cần truy cập Wikipedia và Wikimedia. Hồ sơ thiếu ảnh vẫn hiển thị trên bản đồ.

```powershell
docker compose @demo exec -T api python -m scripts.fetch_hanoi_catalog
docker compose @demo exec -T api python -m scripts.seed_catalog --input /app/data/hanoi_heritages.json
```

## Frontend

Mở terminal khác từ thư mục gốc.

```powershell
Set-Location frontend
npm.cmd ci
$env:VITE_FRONTEND_MODE = 'api'
$env:VITE_API_BASE_URL = '/api/v1'
npm.cmd run dev
```

Giao diện chạy tại `http://127.0.0.1:5173`. Nếu cổng này đang được dùng, chạy `npm.cmd run dev -- --port 5176 --strictPort`. Vite chuyển tiếp `/api` và `/health` đến backend cổng `8001`. Swagger tại `http://127.0.0.1:8001/docs`. Để chạy Preview, đặt `VITE_FRONTEND_MODE=preview` trước khi khởi động Vite.

## Kiểm thử

Chạy từ `frontend/`. Các suite Playwright tự mở Vite trên cổng `5174`.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e

foreach ($suite in @('RUN_CATALOG_API', 'RUN_PRODUCT_API', 'RUN_API_INTEGRATION', 'RUN_EVIDENCE_API')) {
    Set-Item -Path "Env:$suite" -Value '1'
    npm.cmd run test:e2e
    Remove-Item -LiteralPath "Env:$suite"
}
```

Tài liệu về hợp đồng API và các luồng kiểm thử. [DEV_INTEGRATION.md](docs/DEV_INTEGRATION.md) · [API_INTEGRATION.md](frontend/docs/API_INTEGRATION.md) · [TESTING.md](frontend/docs/TESTING.md)
