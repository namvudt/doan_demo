# Heritage VQA — Di sản Việt Nam qua ảnh

Ứng dụng hỏi đáp bằng ảnh với LangGraph multi-agent, ưu tiên Gemini và cấu hình
provider/model theo từng vai trò. Streamlit, CLI và FastAPI dùng chung workflow.

## Cài đặt

Yêu cầu Python 3.12 và uv.

```powershell
uv sync --locked --group dev
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Chỉ sao chép `.env.example` khi chưa có `.env`. Điền `GEMINI_API_KEY` để gọi model
thật; giữ credential trong `.env` hoặc secret của môi trường triển khai.

## Chạy ứng dụng

```powershell
# API demo: không gọi model trả phí
uv run --locked python -m scripts.serve_api --demo --port 8001

# API dùng model đã cấu hình
uv run --locked python -m scripts.serve_api --port 8000

# Giao diện Streamlit
uv run --locked streamlit run app.py
```

Swagger: <http://127.0.0.1:8001/docs> trong demo, hoặc port 8000 khi chạy live.
Các lệnh server chạy riêng ở từng terminal. Hướng dẫn triển khai PostgreSQL,
worker, Docker và frontend: [API server](docs/api-server.md).

Postman: import [Collection](postman/heritage-vqa.postman_collection.json) và
[Demo environment](postman/heritage-vqa-demo.postman_environment.json), rồi chọn
môi trường trong Postman. Bộ 37 API tự lưu token, asset/run ID và hỗ trợ SSE.
[Hướng dẫn Postman](docs/postman.md) · [Thử từng API bằng Swagger](docs/api-swagger-walkthrough.md).

## Deploy Docker trên cổng 8000

Yêu cầu Docker Desktop đang chạy với Linux containers và Docker Compose. Chạy các
lệnh PowerShell từ thư mục `doan_demo`, nơi chứa `compose.yaml`. Khi dùng Docker,
không cần cài Python hoặc uv trên máy host.

Nếu chưa có `.env`, tạo từ mẫu:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Điền cấu hình provider/model và các biến sau trong `.env` trước lần deploy đầu:

- `POSTGRES_PASSWORD`: mật khẩu ngẫu nhiên dạng hex để dùng trong URL kết nối.
- `API_BOOTSTRAP_TOKEN`: token ngẫu nhiên ít nhất 32 ký tự để cấp session.
- `API_MODEL_MODE=live`: dùng model thật; đặt `demo` để thử workflow với dữ liệu mô phỏng.

Giữ nguyên credential đã có khi deploy lại; không commit `.env` vào Git. Compose
cấu hình production với PostgreSQL, API và worker riêng; dữ liệu database và ảnh
được lưu trong Docker volumes.

```powershell
# Kiểm tra cấu hình, build image và chạy các dịch vụ
docker compose config --quiet
docker compose up -d --build --wait

# Kiểm tra container và database/worker readiness
docker compose ps
Invoke-RestMethod http://127.0.0.1:8000/health/ready
```

Readiness thành công trả `status=ready`, `database=true` và `worker=true`.
Swagger: <http://127.0.0.1:8000/docs>. Trong Swagger, nhập `API_BOOTSTRAP_TOKEN`
qua **Authorize** cho header `X-Bootstrap-Token` để tạo session; sau đó dùng
`access_token` của session trong **HTTPBearer**. Health check không gọi model;
tạo run ở chế độ `live` có thể phát sinh phí.

### Cloudflare Tunnel

API được publish tại `127.0.0.1:8000`. Với `cloudflared` chạy trực tiếp trên Windows
cùng máy Docker Desktop, thêm route cho hostname muốn dùng trong Cloudflare Tunnel
và đặt Service URL là `http://127.0.0.1:8000` (HTTP). Sau khi lưu route, mở
`https://<hostname>/docs` hoặc kiểm tra `https://<hostname>/health/ready`.
Tunnel kết nối thành công vẫn cần route này để chuyển request đến API.

### Vận hành và cập nhật

```powershell
# Xem log API và worker; Ctrl+C để thoát xem, server vẫn chạy
docker compose logs -f api worker

# Deploy lại sau khi cập nhật code hoặc .env
docker compose up -d --build --wait

# Dừng và chạy lại các container đã tạo
docker compose stop
docker compose start
```

`docker compose down` gỡ container và network, giữ named volumes. Chỉ thêm `-v`
khi chủ động muốn xóa cả dữ liệu database và ảnh trong volumes.
Chi tiết PostgreSQL, worker, SSE và tích hợp frontend: [API server](docs/api-server.md).

## Workflow và cấu hình

Profile mới tập trung độ chính xác và trải nghiệm: [hanoi-evidence](docs/accuracy-profile.md).
API có `slot_results` để hiển thị kết quả/lý do theo từng ý hỏi và phản hồi hỏi bổ sung
`response_type=unknown`. [Hợp đồng và triển khai](docs/api-slot-contract.md).
Chạy API/worker đồng bộ với profile này bằng
`docker compose -f compose.yaml -f compose.evidence.yaml up -d --build api worker`.
Có nhận định kèm bằng chứng/vùng ảnh, OCR có giới hạn, câu trả lời một phần và hỏi bổ sung
qua API/Streamlit. Thử riêng: `uv run --locked python -m scripts.serve_api --demo --profile hanoi-evidence --port 8001`.
Luồng mặc định được giữ để so sánh; chỉ bật profile mới cho production sau đánh giá pilot.

Kiểm tra đầu vào → điều phối → Visual/Knowledge song song → tổng hợp → đánh giá.
Giao diện có báo cáo trung gian, nguồn trích dẫn, lịch sử phiên và export.
Generation tùy chọn, mặc định tắt. `reviewed` là đánh giá tự động, không bảo đảm
mọi dữ kiện đều chính xác. [Kiến trúc](ARCHITECTURE.md) · [Sơ đồ](docs/langgraph.mmd).

- Cấu hình: [config/default.yaml](config/default.yaml); đổi provider/model/role,
  timeout, token budget, retry và concurrency tại đây hoặc qua biến môi trường.
- LangSmith: đặt `LANGSMITH_TRACING=true`; bật `LANGSMITH_CAPTURE_CONTENT=true`
  để xem prompt/response đã lọc credential. [Hướng dẫn](docs/langsmith.md).
- Log JSON, model diagnostics, metrics và Prometheus: [Observability](docs/observability.md).
- CLI nghiên cứu: `uv run --locked python benchmark_run.py --help`.
- Bộ benchmark di tích/VQA và đề xuất đánh giá Hà Nội: [khảo sát benchmark](docs/benchmark-survey.md).
  Đây là khảo sát nguồn; chưa chạy benchmark chất lượng hệ thống.
- Thử 3 câu VietTravelVQA với Gemini, có khoảng nghỉ và dừng khi 429: [evaluation nhỏ](docs/evaluation-smoke.md).
- Job nền VietTravelVQA, mẫu validation và cách theo dõi: [hướng dẫn job](docs/viettravel-evaluation-job.md).

## Đánh giá và Tái đánh giá (OWLViz & VietTravel)

### 1. Điều kiện chuẩn bị
- Khai báo biến môi trường trong `.env` (khóa Gemini API hoặc `GOOGLE_APPLICATION_CREDENTIALS` cho Vertex AI `vertexai=True`).
- Với **OWLViz**, đặt repo `VizInspector` nằm cùng cấp với `doan_demo` (`../VizInspector/` gồm `data/data_to_submit.csv`, `data/owlviz_manifest.json`, `data/images/` và `scripts/scorer.py`).

### 2. Chạy và tái đánh giá OWLViz (`248` mẫu)

```powershell
# Kiểm thử nhanh luồng công cụ thị giác (offline, không gọi model thật)
uv run --locked pytest tests/test_visual_inspection_owlviz.py

# Chạy thử trên tập 30 mẫu phát triển (dev30) với cấu hình Hybrid
uv run --locked python -m scripts.owlviz_eval_248 --mode dev30 `
  --config config/evaluation/owlviz-multiagent-v1-hybrid.yaml `
  --out-dir reports/evaluation/owlviz-dev30-hybrid --workers 2

# Chạy đầy đủ 248 mẫu OWLViz với cấu hình Hybrid (hỗ trợ resume tự động nếu chạy lại cùng --out-dir)
uv run --locked python -m scripts.owlviz_eval_248 --mode full248 `
  --config config/evaluation/owlviz-multiagent-v1-hybrid.yaml `
  --out-dir reports/evaluation/owlviz-hybrid-rerun --workers 2
```

- **Tái đánh giá từ đầu**: truyền một `--out-dir` mới (hoặc xóa `predictions.jsonl` trong thư mục cũ) để tránh dùng lại cache các ca đã chạy thành công.
- **Đối chiếu cấu hình khác**: thay `--config` bằng `config/evaluation/owlviz-multiagent-v1.yaml` (Full Flash) hoặc `config/evaluation/owlviz-multiagent-v1-flash-lite.yaml` (All Lite).
- Báo cáo tổng hợp và số liệu đối chiếu lưu tại [docs/evaluation/](docs/evaluation/bao-cao-chuong-4-ket-qua-va-danh-gia-raw.md).

### 3. Chạy và tái đánh giá VietTravel (`1,893` mẫu)

```powershell
# 1. Khởi tạo job từ định nghĩa cấu hình (ví dụ Multi-Agent v3)
uv run --locked python -m scripts.evaluation_job create --definition config/evaluation/viettravel-multiagent-full-v3-job.yaml

# 2. Chạy đánh giá (thay <job-dir> bằng đường dẫn job vừa tạo; thêm --resume để chạy tiếp các shard/mẫu còn thiếu)
uv run --locked python -m scripts.evaluation_job run --live <job-dir>
uv run --locked python -m scripts.evaluation_job run --live --resume <job-dir>

# 3. Kiểm tra tiến độ và kết quả
uv run --locked python -m scripts.evaluation_job status <job-dir>

# 4. Chấm LLM Semantic Match sau khi hoàn tất
uv run --locked python -m scripts.llm_semantic_eval <job-dir>
```

## Kiểm tra và tạo lại artifact

```powershell
uv run --locked ruff check .
uv run --locked python -m scripts.check_repo
uv run --locked ruff format --check .
uv run --locked pytest
uv run --locked python -m scripts.api_contract_report
uv run --locked python -m scripts.export_postman
```

Tests mặc định dùng mock, chặn mạng ngoài và không cần API key. HTTP report chạy
API/worker demo riêng, tạo bảng và JSON ở `reports/api-contract/results.md` và
`reports/api-contract/results.json`. Các báo cáo theo lượt chạy không commit.
OpenAPI luôn có ở `/openapi.json`; xuất file tùy chọn bằng
`uv run --locked python -m scripts.export_postman --include-openapi`.

## Cấu trúc repository

| Thư mục | Nội dung |
| --- | --- |
| `agents/`, `core/`, `workflow/` | Agent, provider gateway, graph và hợp đồng dữ liệu |
| `api/`, `migrations/` | API, queue, worker và migration SQLite/PostgreSQL |
| `ui/`, `ui_app.py`, `app.py` | Giao diện Streamlit |
| `tests/`, `scripts/` | Regression tests và lệnh vận hành/kiểm tra |
| `docs/`, `deploy/`, `monitoring/` | Tài liệu hiện hành và cấu hình triển khai |
| `postman/`, `samples/` | Collection/environment mẫu và bốn ảnh di sản |

Giữ mã nguồn, tests, migrations, lockfile, cấu hình và tài liệu dùng chung trong
Git. `.env`, dữ liệu người dùng, log, báo cáo chạy thử, virtualenv và công cụ tải
tạm được Git/Docker bỏ qua. Dependency gốc ở `pyproject.toml`; `uv.lock` dùng cho
uv/CI, `requirements.txt` dùng cho pip/Docker.

Giới hạn hiện tại: chưa có account/OIDC, catalog du lịch, claim-level verifier,
corpus RAG được tuyển chọn hoặc resume node bền vững. Search dùng Wikipedia;
maps URL là liên kết tìm kiếm, không phải tọa độ đã xác minh. Baseline so sánh
chỉ phục vụ mô tả đầu ra/thời gian, chưa có gold dataset để kết luận accuracy.
