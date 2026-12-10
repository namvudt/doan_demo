import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  CircleStop,
  Download,
  FileImage,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  SearchCheck,
} from "lucide-react";
import {
  ApiError,
  createIdempotencyKey,
  evaluateRunModelMode,
  isExecutionTerminal,
  isExecutionSettled,
} from "../../../api/contracts";
import { useApp } from "../../../app/AppContext";
import { ErrorState } from "../../../components/ErrorState";
import { usePreview } from "../../../preview/PreviewProvider";
import { readPreviewRuns } from "../../../preview/heritageQARuns";
import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { Badge, StatusCard } from "../../../ui/Ui";
import { ResilientImage } from "../../../ui/ResilientImage";
import { AnswerCard } from "../components/AnswerCard";
import { ClarificationForm } from "../components/ClarificationForm";
import { EvidencePanel } from "../components/EvidencePanel";
import { FeedbackPanel } from "../components/FeedbackPanel";
import { SaveAnswerButton } from "../components/SaveAnswerButton";
import { SourceReferences } from "../components/SourceReferences";
import {
  PreviewWorkflowProgress,
  RunWorkflowProgress,
} from "../components/WorkflowProgress";
import { useRunDetail } from "../hooks/useRunDetail";
import { executionLabels, resultLabels } from "../runLabels";
import type { HeritageQARating } from "../types/heritageQA.types";
import "../styles/heritageQA.css";

function PreviewRunDetail({ runId }: { runId: string }) {
  const preview = usePreview();
  const app = useApp();
  const run = readPreviewRuns().find((item) => item.id === runId);
  if (!run)
    return (
      <div className="page-shell">
        <EmptyState
          title="Không tìm thấy run Preview"
          icon={<MessageSquareText size={27} />}
        >
          Run mô phỏng chỉ giữ trong tab hiện tại.{" "}
          <Link to="/chat">Tạo run mới</Link>.
        </EmptyState>
      </div>
    );
  const linkedHeritage = preview.heritages.find(
    (item) => item.id === run.heritageId,
  );
  const linkedSources = preview.contentSources.filter((source) =>
    linkedHeritage?.sourceIds.includes(source.id),
  );
  const feedback = (rating: HeritageQARating) => {
    preview.submitFeedback({
      runId: run.id,
      rating,
      note:
        rating === "helpful"
          ? "Phản hồi hữu ích từ trang kết quả Preview."
          : "Cần kiểm tra lại kết quả mô phỏng.",
    });
    app.notify("Đã lưu phản hồi trong UI Preview, chưa gửi backend.");
  };
  return (
    <div className="run-page page-shell chat-result-page">
      <header className="run-header">
        <div>
          <span className="eyebrow">KẾT QUẢ UI PREVIEW</span>
          <h1>{run.question}</h1>
          <div className="detail-badges">
            <Badge tone="success">Đã mô phỏng</Badge>
            <Badge tone={run.status === "reviewed" ? "success" : "accent"}>
              {resultLabels[run.status]}
            </Badge>
          </div>
        </div>
        <Link to="/chat" className="button secondary">
          <MessageSquareText size={16} /> Câu hỏi mới
        </Link>
      </header>
      <div className="run-context-strip">
        <span>
          <FileImage size={15} /> {run.imageName || "Câu hỏi không kèm ảnh"}
        </span>
        <span>{new Date(run.createdAt).toLocaleString("vi-VN")}</span>
      </div>
      <div className="run-layout">
        <section
          className="answer-column"
          aria-label="Câu trả lời và nguồn hỗ trợ"
        >
          <AnswerCard
            meta={<Badge tone="accent">Mô phỏng</Badge>}
            answer={run.answer}
          />
          <SourceReferences
            eyebrow="TƯ LIỆU MINH HỌA"
            sources={linkedSources.map((source, index) => ({
              id: source.id,
              number: index + 1,
              url: source.url,
              title: source.title,
              excerpt: source.summary,
              label:
                source.publisher +
                " · Metadata hồ sơ Preview, chưa phải kết quả truy xuất AI",
            }))}
            emptyText="Chưa có tư liệu minh họa liên kết. Kết quả này chưa đủ nguồn để đối chiếu."
          />
          <FeedbackPanel onRate={feedback} />
        </section>
        <PreviewWorkflowProgress stages={run.stages} />
      </div>
    </div>
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ApiRunDetail({ runId }: { runId: string }) {
  const app = useApp();
  const gate = evaluateRunModelMode(app.capabilities, {
    allowLiveModelCalls: app.allowLiveModelCalls,
    liveModelConsent: app.liveModelConsent,
  });
  const navigate = useNavigate();
  const { state, refresh, draft } = useRunDetail(runId);
  const [assetImageUrl, setAssetImageUrl] = useState<string>();
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [actionError, setActionError] = useState("");
  const assetId = state.run?.asset_id;
  const mutationKeys = useRef(new Map<string, string>());
  const stableActionKey = (name: string) => {
    const existing = mutationKeys.current.get(name);
    if (existing) return existing;
    const created = createIdempotencyKey(name);
    mutationKeys.current.set(name, created);
    return created;
  };
  useEffect(() => {
    setNote(state.feedback?.note || "");
  }, [state.feedback?.note]);
  useEffect(() => {
    setAssetImageUrl(undefined);
    if (!assetId) return;
    let url: string | undefined;
    const controller = new AbortController();
    void app.api
      .assetContent(assetId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setAssetImageUrl(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAssetImageUrl(undefined);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [app.api, assetId]);
  const act = async (name: string, action: () => Promise<unknown>) => {
    setBusy(name);
    setActionError("");
    try {
      await action();
      await refresh();
    } catch (reason) {
      const error = reason instanceof ApiError ? reason : null;
      setActionError(
        `${reason instanceof Error ? reason.message : "Thao tác thất bại."}${error?.requestId ? ` · Request ID: ${error.requestId}` : ""}`,
      );
    } finally {
      setBusy("");
    }
  };
  if (app.restoringIdentity)
    return <StatusCard kind="loading" title="Đang mở lượt hỏi…" />;
  if (!app.apiSession)
    return (
      <div className="page-shell">
        <EmptyState
          title="Đăng nhập để xem câu hỏi đã lưu"
          icon={<Archive size={27} />}
        >
          <Link
            className="button primary"
            to="/dang-nhap"
            state={{ from: `/chat/runs/${runId}` }}
          >
            Đăng nhập
          </Link>{" "}
          bằng tài khoản đã lưu câu hỏi này, hoặc{" "}
          <Link to="/dang-nhap?khach" state={{ from: `/chat/runs/${runId}` }}>
            mở phiên khách
          </Link>{" "}
          đã tạo câu hỏi.
        </EmptyState>
      </div>
    );
  if (state.loading)
    return (
      <div className="page-shell">
        <StatusCard kind="loading" title="Đang tải run và lịch sử sự kiện…" />
      </div>
    );
  if (state.error && !state.run)
    return (
      <div className="page-shell">
        <ErrorState title="Không tải được run">{state.error}</ErrorState>
      </div>
    );
  const run = state.run!;

  return (
    <div className="run-page page-shell chat-result-page">
      <header className="run-header">
        <div className="run-title-with-image">
          {assetImageUrl ? (
            <ResilientImage
              src={assetImageUrl}
              alt="Ảnh đầu vào của run"
              className="run-input-image"
              loading="eager"
              retryable={false}
            />
          ) : (
            <span className="run-image-placeholder">
              <FileImage size={23} />
            </span>
          )}
          <div>
            <span className="eyebrow">
              RUN ·{" "}
              {run.run_kind === "review"
                ? "JUDGE-ONLY REVIEW"
                : run.run_kind === "clarification"
                  ? "BỔ SUNG THÔNG TIN"
                  : "FULL WORKFLOW"}
            </span>
            <h1>{run.question}</h1>
            <div className="detail-badges">
              <Badge
                tone={
                  run.execution_status === "succeeded"
                    ? "success"
                    : run.execution_status === "failed"
                      ? "error"
                      : "info"
                }
              >
                {executionLabels[run.execution_status]}
              </Badge>
              {(state.result?.status || run.result_status) && (
                <Badge
                  tone={
                    (state.result?.status || run.result_status) === "reviewed"
                      ? "success"
                      : "accent"
                  }
                >
                  {resultLabels[
                    state.result?.status || run.result_status || ""
                  ] ||
                    state.result?.status ||
                    run.result_status}
                </Badge>
              )}
              <Badge>{run.model_mode}</Badge>
            </div>
          </div>
        </div>
        <div className="run-header-actions">
          <SaveAnswerButton
            runId={runId}
            saved={run.bookmarked}
            onChange={refresh}
          />
          <Link className="button secondary" to="/chat">
            Câu hỏi mới
          </Link>
        </div>
      </header>
      {state.error && (
        <StatusCard kind="warning" title="Cập nhật chưa hoàn tất">
          {state.error}
        </StatusCard>
      )}
      {actionError && (
        <p className="form-alert" role="alert">
          {actionError}
        </p>
      )}
      {!gate.allowed && (
        <StatusCard kind="warning" title="Tác vụ AI mới đang bị khóa">
          {gate.message}
        </StatusCard>
      )}
      {state.result?.reused_nodes.length ? (
        <StatusCard
          kind="info"
          title="Judge-only review đã tái sử dụng artifact"
        >
          Các stage được backend đánh dấu tái sử dụng:{" "}
          {state.result.reused_nodes.join(", ")}. Chỉ model attempt mới của run
          review xuất hiện trong metrics.
        </StatusCard>
      ) : null}
      <div className="run-action-bar">
        {!isExecutionSettled(run.execution_status) && (
          <Button
            tone="danger"
            disabled={Boolean(busy)}
            onClick={() => act("cancel", () => app.api.cancelRun(runId))}
          >
            <CircleStop size={16} />{" "}
            {run.execution_status === "cancel_requested"
              ? "Đang yêu cầu hủy"
              : "Yêu cầu hủy"}
          </Button>
        )}
        {isExecutionTerminal(run.execution_status) && (
          <Button
            tone="secondary"
            disabled={Boolean(busy) || !gate.allowed}
            onClick={() =>
              act("retry", async () => {
                const next = await app.api.retryRun(
                  runId,
                  stableActionKey("retry"),
                );
                navigate(`/chat/runs/${next.run_id}`);
              })
            }
          >
            <RotateCcw size={16} /> Retry toàn bộ
          </Button>
        )}
        {isExecutionTerminal(run.execution_status) && (
          <Button
            tone="secondary"
            disabled={Boolean(busy) || !gate.allowed}
            onClick={() =>
              act("review", async () => {
                const next = await app.api.reviewRun(
                  runId,
                  stableActionKey("review"),
                );
                navigate(`/chat/runs/${next.run_id}`);
              })
            }
          >
            <SearchCheck size={16} /> Judge-only review
          </Button>
        )}
        {state.result && (
          <>
            <Button
              tone="ghost"
              onClick={() =>
                act("export-json", async () => {
                  const result = await app.api.exportRun(runId, {
                    format: "json",
                  });
                  downloadBlob(
                    result.blob,
                    result.filename || `heritage-${runId}.json`,
                  );
                })
              }
            >
              <Download size={16} /> JSON
            </Button>
            <Button
              tone="ghost"
              onClick={() =>
                act("export-md", async () => {
                  const result = await app.api.exportRun(runId, {
                    format: "markdown",
                  });
                  downloadBlob(
                    result.blob,
                    result.filename || `heritage-${runId}.md`,
                  );
                })
              }
            >
              <Download size={16} /> Markdown
            </Button>
          </>
        )}
        <button className="refresh-link" onClick={() => refresh()}>
          <RefreshCw size={14} /> Làm mới
        </button>
      </div>
      <div className="run-layout">
        <section
          className="answer-column"
          aria-label="Câu trả lời và nguồn hỗ trợ"
        >
          {state.result?.final_response ? (
            <AnswerCard
              title={
                run.execution_status === "awaiting_input"
                  ? "Phần trả lời hiện có"
                  : "Câu trả lời cuối"
              }
              meta={<span>{state.result.duration.toFixed(2)} giây</span>}
              answer={state.result.final_response}
            />
          ) : draft ? (
            <AnswerCard title="Bản nháp trực tiếp" meta={null} answer={draft} draft />
          ) : (
            <StatusCard
              kind={
                isExecutionSettled(run.execution_status) ? "warning" : "loading"
              }
              title={
                isExecutionSettled(run.execution_status)
                  ? run.execution_status === "awaiting_input"
                    ? "Cần bạn bổ sung để tiếp tục"
                    : "Không có câu trả lời cuối khả dụng"
                  : "Workflow đang xử lý"
              }
            >
              {run.error_type
                ? `Lỗi: ${run.error_type}`
                : `Đã ghi nhận ${state.events.length} sự kiện.`}
            </StatusCard>
          )}
          {state.result && run.execution_status === "awaiting_input" && (
            <ClarificationForm
              key={runId}
              runId={runId}
              result={state.result}
            />
          )}
          {state.result && <EvidencePanel result={state.result} />}
          <SourceReferences
            eyebrow="CHỨNG CỨ ĐÃ TRUY XUẤT"
            sources={state.sources.map((source) => ({
              id: source.source_id,
              anchorId: "source-" + source.source_id,
              number: source.number,
              url: source.url,
              title: source.title,
              excerpt: source.snippet,
              label:
                source.type +
                (source.cited
                  ? " · được trích dẫn"
                  : " · đã truy xuất, chưa trích dẫn"),
            }))}
            emptyText="Chưa có nguồn hỗ trợ để đối chiếu."
          />
          <FeedbackPanel
            form={{
              note,
              setNote,
              busy: Boolean(busy),
              rating: state.feedback?.rating,
            }}
            onRate={(rating) =>
              act("feedback", () =>
                app.api.setFeedback(runId, { rating, note }),
              )
            }
          />
        </section>
        <RunWorkflowProgress state={state} />
      </div>
    </div>
  );
}

export function HeritageQAResult() {
  const app = useApp();
  const { runId = "" } = useParams();
  return app.mode === "preview" ? (
    <PreviewRunDetail runId={runId} />
  ) : (
    <ApiRunDetail key={runId} runId={runId} />
  );
}
