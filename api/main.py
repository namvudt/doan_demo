"""Run: uv run uvicorn api.main:app --host 127.0.0.1 --port 8000"""

import asyncio
import hmac
import json
import logging
import os
import re
import time
from contextlib import asynccontextmanager
from io import BytesIO
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, File, Header, Query, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select, text, update
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException

from api.accounts import AccountStore, account_router
from api.catalog import catalog_router
from api.content import content_router
from api.conversations import conversation_router
from api.lifecycle import lifecycle_router
from api.models import Asset, Feedback, ModelAttempt, Run, SessionToken, WorkerHeartbeat
from api.runtime import Runtime
from api.schemas import (
    AssetView,
    BookmarkBody,
    CapabilitiesView,
    ClarificationBody,
    ClarificationView,
    ErrorResponse,
    EventPage,
    EvidenceView,
    FeedbackBody,
    MetricsView,
    PreflightBody,
    PreflightView,
    ResultView,
    RunCreate,
    RunPage,
    RunView,
    SamplesView,
    SessionCreate,
    SessionCreated,
    SessionView,
    SourcesView,
    StepsView,
    WorkflowView,
)
from api.settings import ROOT, Settings
from api.store import SEGMENT_END, TERMINAL, StoreError, owned
from api.telemetry import (
    ProcessMetrics,
    RequestEnvelopeMiddleware,
    attempt_record,
    database_metrics,
    prometheus_text,
)
from api.views import asset_view, public_event, result_view, run_view, timestamp
from api.worker import Worker
from core.presentation import collect_sources, markdown_report, stage_snapshots, usage_summary
from core.runtime_logging import configure_logging, log_context, log_event
from core.schemas import RunResult
from core.tools import crop_root
from workflow.service import validate_review_parent

bearer = HTTPBearer(
    auto_error=False,
    description="Bearer của phiên khách hoặc tài khoản. Dán access_token vào Authorize.",
)
operations_bearer = HTTPBearer(
    auto_error=False,
    scheme_name="OperationsBearer",
    description="Operations only: API_OPERATIONS_TOKEN configured on the server. Never a guest access token.",
)
bootstrap_header = APIKeyHeader(
    name="X-Bootstrap-Token",
    auto_error=False,
    description="Chỉ dùng để cấp session khi server có API_BOOTSTRAP_TOKEN.",
)


def runtime(request: Request):
    return request.app.state.runtime


def principal(
    request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise StoreError(
            401,
            "authentication_required",
            "Create a session, then use Authorize with its access_token",
        )
    return runtime(request).store.authenticate(credentials.credentials)


Owner = Annotated[SessionToken, Depends(principal)]
RuntimeDependency = Annotated[Runtime, Depends(runtime)]


def completed_run(rt, identifier, owner):
    run = rt.store.get_run(identifier, owner)
    if run.result is None:
        if run.execution_status in TERMINAL:
            raise StoreError(
                409,
                "result_unavailable",
                "Run ended without an answer; inspect events and error_type",
            )
        raise StoreError(
            409, "run_not_finished", "Run has not finished; inspect status or subscribe to events"
        )
    return run


def create_app(settings=None, *, manager_factory=None):
    settings = settings or Settings.from_env()
    configure_logging(settings)

    @asynccontextmanager
    async def lifespan(app):
        log_event("api.starting", model_mode=settings.model_mode)
        rt = Runtime(settings, manager_factory=manager_factory)
        rt.config()
        rt.migrate()
        app.state.runtime = rt
        worker = Worker(rt) if settings.embedded_worker else None
        if worker:
            # Readiness should work immediately after lifespan startup.
            worker.heartbeat()
            worker.start()
        log_event("api.ready", model_mode=settings.model_mode)
        try:
            yield
        finally:
            log_event("api.stopping")
            if worker:
                worker.stop()
            rt.db.close()

    app = FastAPI(
        title="Heritage VQA API",
        version="1.2.0",
        lifespan=lifespan,
        description="""## Thử nhanh trên Swagger
1. `POST /api/v1/sessions` → sao chép `access_token`.
2. Nhấn **Authorize**, nhập token trong **HTTPBearer**.
3. `POST /api/v1/assets` để upload ảnh, hoặc `POST /api/v1/samples/{sample_id}/assets`.
4. `POST /api/v1/runs` với `asset_id` và `question` → nhận `run_id` (202).
5. `GET /runs/{run_id}` và `GET /runs/{run_id}/events/history` để quan sát từng bước.
6. `GET /runs/{run_id}/result` khi xong; `include_intermediate=true` để xem bản nháp.

`POST /api/v1/preflight` kiểm tra credential/model theo role mà không sinh nội dung.
`POST /api/v1/runs/{run_id}/review` với `Idempotency-Key` tạo run con, chỉ đánh giá lại
Judge từ ảnh/nguồn/bản nháp đã lưu; dùng run ID mới để đọc events/result/metrics.

`/events` là SSE cho frontend; `/events/history` là JSON thuận tiện thử trên Swagger.
**live** gọi provider thật và có thể phát sinh phí. **demo** chạy đầy đủ graph với dữ liệu mô phỏng.
Kiểm tra mode tại `/api/v1/capabilities` trước khi tạo run.
""",
        swagger_ui_parameters={
            "persistAuthorization": True,
            "displayRequestDuration": True,
            "docExpansion": "none",
            "defaultModelsExpandDepth": 0,
        },
        openapi_tags=[
            {"name": name, "description": description}
            for name, description in [
                ("Health", "Liveness, database/worker readiness."),
                ("Sessions", "Cấp token phiên và thu hồi; quyền sở hữu theo session."),
                ("Configuration", "Mode, giới hạn, profile và workflow công khai."),
                ("Assets", "Ảnh chuẩn hóa PNG, ownership và samples."),
                ("Catalog", "Di tích công khai đã xuất bản; ghi dữ liệu cần operations token."),
                ("Runs", "Hàng đợi bền vững, lịch sử, hủy và retry chủ động."),
                ("Events", "SSE và lịch sử sự kiện JSON có cursor."),
                ("Results", "Câu trả lời, nguồn, các bước và báo cáo."),
                ("Feedback", "Đánh dấu và phản hồi cá nhân theo run."),
            ]
        ],
        responses={
            status: {"model": ErrorResponse}
            for status in (400, 401, 403, 404, 409, 413, 422, 429, 500, 503)
        },
    )
    app.state.process_metrics = ProcessMetrics()
    app.state.settings = settings
    build = os.getenv("HERITAGE_BUILD_REVISION", "development")
    app.state.backend_build = build if re.fullmatch(r"[A-Za-z0-9._+-]{1,160}", build) else "unknown"
    app.add_middleware(RequestEnvelopeMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Idempotency-Key",
            "Last-Event-ID",
            "X-Bootstrap-Token",
        ],
        expose_headers=["X-Request-ID", "X-Backend-Build", "Location"],
        allow_credentials=False,
    )

    def error_response(request, status, code, message, details=None):
        headers = {"WWW-Authenticate": "Bearer"} if status == 401 else {}
        return JSONResponse(
            status_code=status,
            content={
                "error": {
                    "code": code,
                    "message": message,
                    "request_id": getattr(request.state, "request_id", str(uuid4())),
                    **({"details": details} if details is not None else {}),
                }
            },
            headers=headers,
        )

    @app.exception_handler(StoreError)
    async def store_error(request, exc):
        log_event(
            "http.rejected", level=logging.WARNING, status_code=exc.status, error_code=exc.code
        )
        return error_response(request, exc.status, exc.code, exc.message, exc.details)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exc):
        if getattr(request.state, "body_too_large", False):
            return error_response(
                request, 413, "body_too_large", "Request body exceeds upload limit"
            )
        log_event("http.validation_failed", status_code=422)
        # ValidationError.input can contain bearer tokens, private questions or bytes.
        fields = [".".join(map(str, e["loc"])) for e in exc.errors()]
        return error_response(
            request, 422, "validation_error", "Check request fields: " + ", ".join(fields)
        )

    @app.exception_handler(HTTPException)
    async def http_error(request, exc):
        if getattr(request.state, "body_too_large", False):
            return error_response(
                request, 413, "body_too_large", "Request body exceeds upload limit"
            )
        return error_response(
            request, exc.status_code, "http_error", "Request could not be processed"
        )

    @app.exception_handler(Exception)
    async def unexpected_error(request, exc):
        return error_response(
            request, 500, "internal_error", "Internal error; use X-Request-ID for investigation"
        )

    @app.get("/", include_in_schema=False)
    def index():
        return RedirectResponse("/docs")

    @app.get("/health/live", tags=["Health"])
    def live():
        return {"status": "ok"}

    @app.get("/health/ready", tags=["Health"])
    def ready(rt: RuntimeDependency, response: Response):
        try:
            with rt.db.session() as session:
                session.execute(text("SELECT 1"))
                worker = session.scalar(select(func.max(WorkerHeartbeat.heartbeat_at)))
            worker_ready = worker is not None and worker > time.time() - settings.lease_seconds
            response.status_code = 200 if worker_ready else 503
            return {
                "status": "ready" if worker_ready else "worker_unavailable",
                "database": True,
                "worker": worker_ready,
                "model_mode": settings.model_mode,
            }
        except Exception:
            response.status_code = 503
            return {"status": "database_unavailable", "database": False, "worker": False}

    @app.post("/api/v1/sessions", tags=["Sessions"], response_model=SessionCreated, status_code=201)
    def create_session(
        body: SessionCreate,
        rt: RuntimeDependency,
        bootstrap: Annotated[str | None, Depends(bootstrap_header)],
    ):
        expected = settings.bootstrap_token.get_secret_value()
        if expected and not hmac.compare_digest(expected.encode(), (bootstrap or "").encode()):
            raise StoreError(
                403,
                "bootstrap_required",
                "A valid X-Bootstrap-Token is required to create sessions",
            )
        record, token = rt.store.create_session(body.label)
        return SessionCreated(
            session_id=record.id, access_token=token, expires_at=timestamp(record.expires_at)
        )

    @app.get("/api/v1/sessions/me", tags=["Sessions"], response_model=SessionView)
    def me(owner: Owner):
        return SessionView(
            session_id=owner.id, label=owner.label, expires_at=timestamp(owner.expires_at)
        )

    @app.delete("/api/v1/sessions/me", tags=["Sessions"], status_code=204)
    def revoke(owner: Owner, rt: RuntimeDependency):
        if AccountStore(rt.db, settings).revoke_current(owner):
            return Response(status_code=204)
        with rt.db.session() as session:
            session.get(SessionToken, owner.id).revoked = True
            identifiers = list(
                session.scalars(
                    select(Run.id).where(
                        Run.owner_id == owner.id,
                        Run.execution_status.in_(
                            ["queued", "running", "cancel_requested", "awaiting_input"]
                        ),
                    )
                )
            )
        for identifier in identifiers:
            rt.store.cancel(identifier, owner.id)
        return Response(status_code=204)

    @app.get("/api/v1/capabilities", tags=["Configuration"], response_model=CapabilitiesView)
    def capabilities(rt: RuntimeDependency):
        config = rt.config()
        manager = rt.manager(config)
        try:
            status = manager.get_status()
        finally:
            manager.close()
        return {
            "api_version": "v1",
            "config_hash": config.snapshot()["config_hash"],
            "model_mode": settings.model_mode,
            "model_configured": status["ready"],
            "accuracy": {
                "enabled": config.accuracy.enabled,
                "pilot_region": config.accuracy.pilot_region,
                "max_clarifications": config.accuracy.max_clarifications,
                "recognition": config.accuracy.recognition.model_dump(),
                "budget": config.budget.model_dump(
                    include={"max_llm_calls", "deadline_seconds", "request_timeout_seconds"}
                ),
            },
            "missing_roles": status["missing_roles"],
            "max_upload_bytes": min(settings.max_upload_bytes, config.max_image_bytes),
            "max_image_pixels": config.max_image_pixels,
            "max_question_characters": 4000,
            "profiles": [
                {
                    "id": "default",
                    "workflow_version": config.workflow_version,
                    "generation_enabled": config.enable_generation,
                }
            ],
            "session_bootstrap_required": bool(settings.bootstrap_token.get_secret_value()),
            "features": {
                "heritage_catalog": True,
                "heritage_coordinates": True,
                "heritage_media": True,
                "heritage_asset_import": True,
                "accounts": True,
                "conversations": True,
                "heritage_favorites": True,
                "content_editorial": True,
                "run_retention": True,
                "durable_node_recovery": settings.durable_checkpoints,
            },
        }

    @app.get("/api/v1/workflow", tags=["Configuration"], response_model=WorkflowView)
    def workflow(owner: Owner, rt: RuntimeDependency):
        from core.presentation import STAGES

        return {
            "version": rt.config().workflow_version,
            "stages": [
                {"id": name, "title": info[1], "description": info[2]}
                for name, info in STAGES.items()
            ],
            "diagram": (ROOT / "docs/langgraph.mmd").read_text(encoding="utf-8"),
        }

    @app.post("/api/v1/assets", tags=["Assets"], response_model=AssetView, status_code=201)
    async def upload(
        owner: Owner,
        rt: RuntimeDependency,
        file: Annotated[
            UploadFile, File(description="JPEG, PNG hoặc WebP; kiểm tra nội dung thực.")
        ],
    ):
        try:
            data = await file.read(min(settings.max_upload_bytes, rt.config().max_image_bytes) + 1)
        finally:
            await file.close()
        return asset_view(await run_in_threadpool(rt.save_asset, owner.id, data))

    @app.get("/api/v1/assets", tags=["Assets"], response_model=list[AssetView])
    def assets(
        owner: Owner,
        rt: RuntimeDependency,
        limit: int = Query(50, ge=1, le=100),
        offset: int = Query(0, ge=0),
    ):
        with rt.db.session() as session:
            records = list(
                session.scalars(
                    select(Asset)
                    .where(Asset.owner_id == owner.id)
                    .order_by(Asset.created_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
        return [asset_view(item) for item in records]

    @app.get("/api/v1/assets/{asset_id}", tags=["Assets"], response_model=AssetView)
    def asset_info(asset_id: UUID, owner: Owner, rt: RuntimeDependency):
        with rt.db.session() as session:
            return asset_view(owned(session, Asset, asset_id, owner.id))

    @app.get(
        "/api/v1/assets/{asset_id}/content",
        tags=["Assets"],
        response_class=FileResponse,
        responses={200: {"content": {"image/png": {}}}},
    )
    def asset_content(asset_id: UUID, owner: Owner, rt: RuntimeDependency):
        with rt.db.session() as session:
            asset = owned(session, Asset, asset_id, owner.id)
        path = rt.asset_path(asset.storage_key)
        if not path.is_file():
            raise StoreError(404, "asset_missing", "Stored image was not found")
        return FileResponse(path, media_type="image/png", filename=f"{asset.id}.png")

    @app.delete("/api/v1/assets/{asset_id}", tags=["Assets"], status_code=204)
    def delete_asset(asset_id: UUID, owner: Owner, rt: RuntimeDependency):
        rt.delete_asset(asset_id, owner.id)
        return Response(status_code=204)

    samples = {
        p.stem: p
        for p in (ROOT / "samples").glob("*")
        if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    }

    @app.get("/api/v1/samples", tags=["Assets"], response_model=SamplesView)
    def sample_list():
        return {
            "items": [{"sample_id": key, "title": key.replace("_", " ")} for key in sorted(samples)]
        }

    @app.post(
        "/api/v1/samples/{sample_id}/assets",
        tags=["Assets"],
        response_model=AssetView,
        status_code=201,
    )
    def use_sample(sample_id: str, owner: Owner, rt: RuntimeDependency):
        path = samples.get(sample_id)
        if path is None:
            raise StoreError(404, "sample_not_found", "Select a sample_id from GET /samples")
        return asset_view(rt.save_asset(owner.id, path.read_bytes()))

    @app.post("/api/v1/runs", tags=["Runs"], response_model=RunView, status_code=202)
    def create_run(
        body: RunCreate,
        owner: Owner,
        rt: RuntimeDependency,
        response: Response,
        request: Request,
        key: Annotated[
            str | None, Header(alias="Idempotency-Key", min_length=1, max_length=128)
        ] = None,
    ):
        existing = rt.store.find_replay(owner.id, key, rt.store.request_hash(body))
        if existing:
            request.state.run_id = existing.id
            log_event("run.replayed", run_id=existing.id, trace_id=existing.id)
            response.headers["Location"] = f"/api/v1/runs/{existing.id}"
            return run_view(existing)
        if (body.location_hint or body.heritage_id) and not rt.config().accuracy.enabled:
            raise StoreError(422, "profile_mismatch", "Location hints require the evidence profile")
        rt.check_model_ready()
        record = rt.store.create_run(
            owner.id, body, rt.config().snapshot(), settings.model_mode, key
        )
        response.headers["Location"] = f"/api/v1/runs/{record.id}"
        request.state.run_id = record.id
        log_event(
            "run.queued",
            run_id=record.id,
            trace_id=record.id,
            parent_run_id=record.parent_run_id,
            model_mode=record.model_mode,
        )
        return run_view(record)

    @app.post("/api/v1/preflight", tags=["Workflow"], response_model=PreflightView)
    def preflight(body: PreflightBody, owner: Owner, rt: RuntimeDependency):
        """Check credentials/model metadata without generating content. Does not verify generation quota."""
        manager = rt.manager()
        try:
            return manager.preflight(body.roles, force=body.force)
        finally:
            manager.close()

    @app.get("/api/v1/runs", tags=["Runs"], response_model=RunPage)
    def list_runs(
        owner: Owner,
        rt: RuntimeDependency,
        limit: int = Query(20, ge=1, le=100),
        offset: int = Query(0, ge=0),
        saved_only: bool = False,
        execution_status: str | None = Query(
            None,
            pattern="^(queued|running|cancel_requested|succeeded|failed|cancelled|awaiting_input)$",
        ),
    ):
        conditions = [Run.owner_id == owner.id, Run.deleted_at.is_(None)]
        if saved_only:
            conditions.append(Run.bookmarked.is_(True))
        if execution_status:
            conditions.append(Run.execution_status == execution_status)
        with rt.db.session() as session:
            total = session.scalar(select(func.count()).select_from(Run).where(*conditions))
            records = list(
                session.scalars(
                    select(Run)
                    .where(*conditions)
                    .order_by(Run.created_at.desc(), Run.id)
                    .limit(limit)
                    .offset(offset)
                )
            )
        return RunPage(
            items=[run_view(item) for item in records], total=total, limit=limit, offset=offset
        )

    @app.get("/api/v1/runs/{run_id}", tags=["Runs"], response_model=RunView)
    def get_run(run_id: UUID, owner: Owner, rt: RuntimeDependency):
        return run_view(rt.store.get_run(run_id, owner.id))

    @app.post("/api/v1/runs/{run_id}/cancel", tags=["Runs"], response_model=RunView)
    def cancel(run_id: UUID, owner: Owner, rt: RuntimeDependency):
        run = rt.store.cancel(run_id, owner.id)
        log_event("run.cancel", run_id=run.id, trace_id=run.id, status=run.execution_status)
        return run_view(run)

    @app.post("/api/v1/runs/{run_id}/retry", tags=["Runs"], response_model=RunView, status_code=202)
    def retry(
        run_id: UUID,
        owner: Owner,
        rt: RuntimeDependency,
        response: Response,
        request: Request,
        key: Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=128)],
    ):
        parent = rt.store.get_run(run_id, owner.id)
        if parent.execution_status not in TERMINAL:
            raise StoreError(409, "run_active", "Cancel or finish the original run before retrying")
        body = RunCreate(
            asset_id=parent.asset_id,
            question=parent.question,
            audience=parent.audience,
            parent_run_id=parent.id,
            location_hint=(parent.input_context or {}).get("location_hint"),
            focus_box=(parent.input_context or {}).get("focus_box"),
        )
        log_event("run.retry", parent_run_id=parent.id)
        return create_run(body, owner, rt, response, request, key)

    @app.post(
        "/api/v1/runs/{run_id}/review", tags=["Runs"], response_model=RunView, status_code=202
    )
    def review_run(
        run_id: UUID,
        owner: Owner,
        rt: RuntimeDependency,
        response: Response,
        request: Request,
        key: Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=128)],
    ):
        """Create a child run that reuses stored evidence/draft and executes only Judge. Original run is preserved."""
        parent = rt.store.get_run(run_id, owner.id)
        body = RunCreate(
            asset_id=parent.asset_id,
            question=parent.question,
            audience=parent.audience,
            parent_run_id=parent.id,
            location_hint=(parent.input_context or {}).get("location_hint"),
        )
        existing = rt.store.find_replay(owner.id, key, rt.store.request_hash(body, "review"))
        if existing:
            response.headers["Location"] = f"/api/v1/runs/{existing.id}"
            request.state.run_id = existing.id
            return run_view(existing)
        if parent.execution_status not in TERMINAL:
            raise StoreError(409, "run_active", "Finish the original run before reviewing")
        if parent.model_mode != settings.model_mode:
            raise StoreError(409, "mode_mismatch", "Review must use the original model mode")
        try:
            validate_review_parent(parent.result or {})
        except (ValueError, TypeError):
            raise StoreError(
                409,
                "review_artifacts_missing",
                "A draft, original image and source evidence are required",
            ) from None
        with rt.db.session() as session:
            asset = owned(session, Asset, parent.asset_id, owner.id)
            if not rt.asset_path(asset.storage_key).is_file():
                raise StoreError(
                    409, "review_artifacts_missing", "Original image is no longer available"
                )
        rt.check_model_ready(["judge"])
        record = rt.store.create_run(
            owner.id, body, rt.config().snapshot(), settings.model_mode, key, run_kind="review"
        )
        request.state.run_id = record.id
        response.headers["Location"] = f"/api/v1/runs/{record.id}"
        log_event(
            "run.review_queued", run_id=record.id, trace_id=record.id, parent_run_id=parent.id
        )
        return run_view(record)

    @app.get("/api/v1/runs/{run_id}/events/history", tags=["Events"], response_model=EventPage)
    def history(
        run_id: UUID,
        owner: Owner,
        rt: RuntimeDependency,
        after: int = Query(0, ge=0),
        limit: int = Query(100, ge=1, le=500),
        include_draft: bool = False,
    ):
        run = rt.store.get_run(run_id, owner.id)
        records = rt.store.events(run_id, after, limit)
        return EventPage(
            run_id=run_id,
            items=[public_event(e, include_draft) for e in records],
            next_after=records[-1].sequence if records else after,
            terminal=run.execution_status in SEGMENT_END,
        )

    @app.get(
        "/api/v1/runs/{run_id}/events",
        tags=["Events"],
        response_class=StreamingResponse,
        responses={
            200: {
                "content": {"text/event-stream": {}},
                "description": "SSE; dùng /events/history nếu Swagger chờ stream không kết thúc.",
            }
        },
    )
    async def stream_events(
        run_id: UUID,
        request: Request,
        owner: Owner,
        rt: RuntimeDependency,
        after: int = Query(0, ge=0),
        include_draft: bool = False,
        last_id: Annotated[int | None, Header(alias="Last-Event-ID", ge=0)] = None,
    ):
        await run_in_threadpool(rt.store.get_run, run_id, owner.id)
        cursor = max(after, last_id or 0)

        async def stream():
            position, sent = cursor, 0
            heartbeat_at = 0.0
            started = time.monotonic()
            reason = "disconnected"
            metrics = request.app.state.process_metrics
            metrics.stream(active=1, connections=1)
            with log_context(run_id=str(run_id), trace_id=str(run_id)):
                log_event("sse.opened", after=cursor)
                try:
                    while not await request.is_disconnected():
                        try:
                            auth = request.headers.get("authorization", "").split(" ", 1)[-1]
                            await run_in_threadpool(rt.store.authenticate, auth)
                        except StoreError:
                            reason = "session_expired"
                            yield "event: session.expired\ndata: {}\n\n"
                            return
                        records = await run_in_threadpool(rt.store.events, run_id, position, 100)
                        for record in records:
                            payload = public_event(record, include_draft).model_dump(mode="json")
                            yield f"id: {record.sequence}\nevent: {record.event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
                            position = record.sequence
                            sent += 1
                            metrics.stream(events=1)
                        current = await run_in_threadpool(rt.store.get_run, run_id, owner.id)
                        if (
                            current.execution_status in SEGMENT_END
                            and position >= current.event_count
                        ):
                            reason = "terminal"
                            return
                        if time.monotonic() - heartbeat_at >= 10:
                            yield ": heartbeat\n\n"
                            heartbeat_at = time.monotonic()
                        await asyncio.sleep(settings.poll_seconds)
                except asyncio.CancelledError:
                    reason = "disconnected"
                    raise
                except Exception as exc:
                    reason = "error"
                    log_event("sse.error", level=logging.ERROR, error=exc)
                    raise
                finally:
                    metrics.stream(active=-1)
                    log_event(
                        "sse.closed",
                        after=cursor,
                        sequence=position,
                        events_sent=sent,
                        duration_ms=round((time.monotonic() - started) * 1000, 3),
                        reason=reason,
                    )

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.get("/api/v1/runs/{run_id}/result", tags=["Results"], response_model=ResultView)
    def result(
        run_id: UUID, owner: Owner, rt: RuntimeDependency, include_intermediate: bool = False
    ):
        return result_view(completed_run(rt, run_id, owner.id), include_intermediate)

    @app.get("/api/v1/runs/{run_id}/sources", tags=["Results"], response_model=SourcesView)
    def sources(run_id: UUID, owner: Owner, rt: RuntimeDependency):
        run = rt.store.get_run(run_id, owner.id)
        records = rt.store.events(run_id, 0, 500)
        events = [e.payload for e in records if e.event.startswith("stage.")]
        payload = {**(run.result or {}), "events": events}
        return {"run_id": run.id, "items": collect_sources(payload)}

    @app.get("/api/v1/runs/{run_id}/evidence", tags=["Results"], response_model=EvidenceView)
    def evidence(run_id: UUID, owner: Owner, rt: RuntimeDependency):
        record = completed_run(rt, run_id, owner.id)
        result = RunResult.model_validate(record.result)
        return {
            "run_id": record.id,
            **{
                key: getattr(result, key)
                for key in (
                    "result_schema_version",
                    "answer_status",
                    "recognition",
                    "location_hint",
                    "requested_slots",
                    "evidence",
                    "claims",
                    "candidates",
                    "image_quality",
                    "regions",
                    "tool_calls",
                )
            },
        }

    @app.get(
        "/api/v1/runs/{run_id}/regions/{region_id}/image",
        tags=["Results"],
        responses={200: {"content": {"image/png": {}}}},
    )
    def region_image(run_id: UUID, region_id: str, owner: Owner, rt: RuntimeDependency):
        record = completed_run(rt, run_id, owner.id)
        region = next(
            (r for r in record.result.get("regions", []) if r["region_id"] == region_id), None
        )
        if region is None:
            raise StoreError(404, "region_not_found", "Region does not belong to this run")
        with rt.db.session() as session:
            asset = owned(session, Asset, record.asset_id, owner.id)
            path = rt.asset_path(asset.storage_key)
        if not path.is_file():
            raise StoreError(404, "asset_missing", "Original image is unavailable")
        data = crop_root(
            path.read_bytes(),
            region["box"],
            region.get("preprocess", "none"),
            **region.get("zoom", {}),
        )
        return StreamingResponse(
            BytesIO(data), media_type="image/png", headers={"Cache-Control": "private, no-store"}
        )

    @app.get("/api/v1/runs/{run_id}/clarification", tags=["Runs"], response_model=ClarificationView)
    def clarification(run_id: UUID, owner: Owner, rt: RuntimeDependency):
        record = completed_run(rt, run_id, owner.id)
        return {
            "run_id": record.id,
            "execution_status": record.execution_status,
            "clarification": record.result.get("clarification"),
            "continuation_run_id": (record.input_context or {}).get("continuation_run_id"),
        }

    @app.post(
        "/api/v1/runs/{run_id}/clarification",
        tags=["Runs"],
        response_model=RunView,
        status_code=202,
    )
    def submit_clarification(
        run_id: UUID,
        body: ClarificationBody,
        owner: Owner,
        rt: RuntimeDependency,
        response: Response,
        request: Request,
        key: Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=128)],
    ):
        """Continue from stored evidence. Consumes one pending revision atomically; keeps parent immutable."""
        parent = completed_run(rt, run_id, owner.id)
        policy = rt.config().accuracy
        previous = RunResult.model_validate(parent.result)
        if parent.model_mode != settings.model_mode or not policy.enabled:
            raise StoreError(
                409,
                "profile_mismatch",
                "Continue with the original evidence profile and model mode",
            )
        if not body.answer.strip() and body.asset_id is None and not body.selected_candidate:
            raise StoreError(422, "clarification_empty", "Provide an answer or an additional image")
        pending = previous.clarification or {}
        if not pending:
            raise StoreError(409, "clarification_not_pending", "Run has no clarification")
        if body.selected_candidate and body.selected_candidate not in pending.get("options", []):
            raise StoreError(422, "candidate_invalid", "Select a candidate from this clarification")
        context = {
            "answer": body.answer.strip(),
            "clarification_id": body.clarification_id,
            "revision": body.revision,
            "rounds": int(pending["rounds"]) + 1,
        }
        if body.selected_candidate:
            context["selected_candidate"] = body.selected_candidate
        focus = body.focus_box or (
            (parent.input_context or {}).get("focus_box") if body.asset_id is None else None
        )
        if focus:
            context["focus_box"] = list(focus)
        create_body = RunCreate(
            asset_id=body.asset_id or parent.asset_id,
            question=parent.question,
            audience=parent.audience,
            parent_run_id=parent.id,
            focus_box=focus,
        )
        existing = rt.store.find_replay(
            owner.id, key, rt.store.request_hash(create_body, "clarification", context)
        )
        if existing:
            response.headers["Location"] = f"/api/v1/runs/{existing.id}"
            request.state.run_id = existing.id
            return run_view(existing)
        if context["rounds"] > policy.max_clarifications:
            raise StoreError(
                409, "clarification_limit", "Clarification limit reached; start a new question"
            )
        used = int(previous.continuation_context.get("total_llm_calls", 0)) + len(previous.calls)
        if used >= policy.max_conversation_llm_calls:
            raise StoreError(409, "conversation_budget", "Conversation model budget exhausted")
        rt.check_model_ready()
        child = rt.store.create_run(
            owner.id,
            create_body,
            rt.config().snapshot(),
            settings.model_mode,
            key,
            run_kind="clarification",
            input_context=context,
        )
        response.headers["Location"] = f"/api/v1/runs/{child.id}"
        request.state.run_id = child.id
        return run_view(child)

    @app.get("/api/v1/runs/{run_id}/steps", tags=["Results"], response_model=StepsView)
    def steps(run_id: UUID, owner: Owner, rt: RuntimeDependency, include_draft: bool = False):
        rt.store.get_run(run_id, owner.id)
        records = rt.store.events(run_id, 0, 500)
        events = [
            public_event(e, include_draft).data for e in records if e.event.startswith("stage.")
        ]
        return {"run_id": str(run_id), "items": stage_snapshots(events)}

    @app.get("/api/v1/runs/{run_id}/metrics", tags=["Results"], response_model=MetricsView)
    def metrics(run_id: UUID, owner: Owner, rt: RuntimeDependency):
        run = rt.store.get_run(run_id, owner.id)
        payload = run.result or {}
        with rt.db.session() as session:
            attempts = [
                attempt_record(row)
                for row in session.scalars(
                    select(ModelAttempt)
                    .where(ModelAttempt.run_id == run.id)
                    .order_by(ModelAttempt.attempt)
                )
            ]
        calls = attempts or payload.get("calls", [])
        return {
            "run_id": run.id,
            "model_mode": run.model_mode,
            "duration": payload.get("duration"),
            "usage": usage_summary(calls),
            "calls": calls,
            "workflow_version": run.config_snapshot.get("workflow_version"),
            "config_hash": run.config_snapshot.get("config_hash"),
        }

    @app.get(
        "/api/v1/operations/metrics",
        tags=["Operations"],
        response_class=Response,
        responses={
            200: {
                "content": {"text/plain": {}},
                "description": "Prometheus metrics; requires API_OPERATIONS_TOKEN, not a guest token.",
            }
        },
    )
    def operations_metrics(
        request: Request,
        rt: RuntimeDependency,
        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(operations_bearer)],
    ):
        expected = settings.operations_token.get_secret_value()
        if not expected:
            raise StoreError(
                503,
                "operations_disabled",
                "Configure API_OPERATIONS_TOKEN to enable operations metrics",
            )
        if credentials is None or not hmac.compare_digest(
            credentials.credentials.encode(), expected.encode()
        ):
            raise StoreError(401, "operations_unauthorized", "Use the operations token")
        lines = database_metrics(rt) + request.app.state.process_metrics.render()
        return Response(prometheus_text(lines), media_type="text/plain; version=0.0.4")

    @app.get("/api/v1/runs/{run_id}/export", tags=["Results"])
    def export(
        run_id: UUID,
        owner: Owner,
        rt: RuntimeDependency,
        format: Annotated[str, Query(pattern="^(json|markdown)$")] = "json",
        include_intermediate: bool = False,
    ):
        run = completed_run(rt, run_id, owner.id)
        if format == "markdown":
            payload, media_type, extension = (
                markdown_report(run.result, include_intermediate=include_intermediate),
                "text/markdown",
                "md",
            )
            payload = f"Mode: {run.model_mode}\n\n" + payload
        else:
            payload = json.dumps(
                result_view(run, include_intermediate).model_dump(mode="json"),
                ensure_ascii=False,
                indent=2,
            )
            media_type, extension = "application/json", "json"
        return Response(
            payload,
            media_type=media_type,
            headers={
                "Content-Disposition": f'attachment; filename="heritage-{run.id}.{extension}"'
            },
        )

    @app.put("/api/v1/runs/{run_id}/bookmark", tags=["Feedback"], response_model=RunView)
    def bookmark(run_id: UUID, body: BookmarkBody, owner: Owner, rt: RuntimeDependency):
        with rt.db.session() as session:
            owned(session, Run, run_id, owner.id)
            session.execute(update(Run).where(Run.id == str(run_id)).values(bookmarked=body.saved))
        return run_view(rt.store.get_run(run_id, owner.id))

    @app.put("/api/v1/runs/{run_id}/feedback", tags=["Feedback"], response_model=FeedbackBody)
    @app.post("/api/v1/runs/{run_id}/feedback", tags=["Feedback"], response_model=FeedbackBody)
    def feedback(run_id: UUID, body: FeedbackBody, owner: Owner, rt: RuntimeDependency):
        with rt.db.session() as session:
            # Lock run to serialize concurrent upserts of its feedback.
            owned(session, Run, run_id, owner.id)
            session.execute(
                update(Run).where(Run.id == str(run_id)).values(bookmarked=Run.bookmarked)
            )
            record = session.get(Feedback, str(run_id))
            if record:
                record.rating, record.note, record.updated_at = body.rating, body.note, time.time()
            else:
                session.add(
                    Feedback(
                        run_id=str(run_id),
                        rating=body.rating,
                        note=body.note,
                        updated_at=time.time(),
                    )
                )
        return body

    @app.get("/api/v1/runs/{run_id}/feedback", tags=["Feedback"], response_model=FeedbackBody)
    def get_feedback(run_id: UUID, owner: Owner, rt: RuntimeDependency):
        with rt.db.session() as session:
            owned(session, Run, run_id, owner.id)
            record = session.get(Feedback, str(run_id))
            return (
                FeedbackBody(rating=record.rating, note=record.note) if record else FeedbackBody()
            )

    app.include_router(
        catalog_router(
            settings,
            runtime_dependency=runtime,
            principal_dependency=principal,
            operations_security=operations_bearer,
        )
    )
    app.include_router(
        conversation_router(runtime_dependency=runtime, principal_dependency=principal)
    )
    for factory in (account_router, content_router, lifecycle_router):
        app.include_router(
            factory(
                settings,
                runtime_dependency=runtime,
                principal_dependency=principal,
                operations_security=operations_bearer,
            )
        )
    return app


app = create_app()
