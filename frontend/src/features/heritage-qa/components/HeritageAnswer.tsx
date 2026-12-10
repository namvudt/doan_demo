import { FileImage, MapPin, MessageSquareText, Send } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  createIdempotencyKey,
  evaluateRunModelMode,
  isExecutionSettled,
} from "../../../api/contracts";
import { useApp } from "../../../app/AppContext";
import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { savePreviewRun } from "../../../preview/heritageQARuns";
import { usePreview } from "../../../preview/PreviewProvider";
import { Markdown } from "../../../ui/Markdown";
import { ResilientImage } from "../../../ui/ResilientImage";
import { StatusCard } from "../../../ui/Ui";
import { useRunDetail } from "../hooks/useRunDetail";
import { answerFromPreview, heritageAnswerUrl } from "../publicQuestions";
import { executionLabels } from "../runLabels";
import type { ApiRunState, PreviewRun } from "../types/heritageQA.types";
import { ClarificationForm } from "./ClarificationForm";
import { EvidencePanel } from "./EvidencePanel";
import { SourceReferences } from "./SourceReferences";
import { SaveAnswerButton } from "./SaveAnswerButton";

function HeritageAnswer({
  question,
  image,
  imageName,
  details,
  children,
}: {
  question: string;
  image?: string;
  imageName?: string;
  details?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="site-qa-answer">
      <aside className="site-qa-sidebar">
        <section className="site-qa-card site-qa-summary">
          <h2>Câu hỏi của bạn</h2>
          {image && (
            <ResilientImage
              src={image}
              className="site-qa-summary-photo"
              alt="Ảnh di tích đã gửi"
              loading="eager"
              retryable={false}
            />
          )}
          {imageName && (
            <p className="site-qa-filename">
              <FileImage size={16} /> {imageName}
            </p>
          )}
          <p className="site-qa-summary-question">{question}</p>
        </section>
        {details}
      </aside>
      <div className="site-qa-response">{children}</div>
    </div>
  );
}

function FollowUp({
  onSend,
  maxLength = 3000,
  disabled = false,
}: {
  onSend: (question: string) => Promise<void>;
  maxLength?: number;
  disabled?: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);
  return (
    <form
      className="site-qa-followup site-qa-card"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!question.trim() || sending.current || disabled) return;
        sending.current = true;
        setBusy(true);
        setError("");
        try {
          await onSend(question.trim());
          setQuestion("");
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Không gửi được câu hỏi tiếp theo.",
          );
        } finally {
          sending.current = false;
          setBusy(false);
        }
      }}
    >
      <input
        required
        aria-label="Nhập câu hỏi tiếp theo"
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
        maxLength={maxLength}
        disabled={busy || disabled}
        placeholder="Hỏi thêm về di tích này…"
      />
      <Button type="submit" disabled={disabled || busy || !question.trim()}>
        <Send size={16} /> {busy ? "Đang gửi…" : "Gửi"}
      </Button>
      {error && (
        <p className="site-qa-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export function PreviewHeritageAnswer({
  run,
  file,
}: {
  run: PreviewRun;
  file?: File | null;
}) {
  const preview = usePreview();
  const heritage = preview.heritages.find((item) => item.id === run.heritageId);
  const sources = preview.contentSources.filter((source) =>
    heritage?.sourceIds.includes(source.id),
  );
  const [fileUrl, setFileUrl] = useState<string>();
  const [turns, setTurns] = useState(run.followUps ?? []);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setFileUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <HeritageAnswer
      question={run.question}
      image={fileUrl || heritage?.media[0]?.url}
      imageName={run.imageName}
    >
      <article className="site-qa-card site-qa-answer-card">
        <div className="site-qa-assistant">
          <span>
            <MessageSquareText size={19} /> Trợ lý di sản
          </span>
          <small>Dữ liệu minh họa</small>
        </div>
        <h2>{heritage?.name || "Câu trả lời mẫu"}</h2>
        {heritage && (
          <p className="site-qa-location">
            <MapPin size={17} /> {heritage.address || heritage.province}
          </p>
        )}
        <Markdown>{run.answer}</Markdown>
        {heritage && /^Đây là di tích nào/.test(run.question) && (
          <>
            <section>
              <h3>Thông tin lịch sử</h3>
              <p>{heritage.history}</p>
            </section>
            <section>
              <h3>Giá trị văn hóa</h3>
              <p>{heritage.culturalValue}</p>
            </section>
          </>
        )}
        {sources.length > 0 && (
          <SourceReferences
            title="Nguồn tư liệu minh họa"
            sources={sources.map((source, index) => ({
              id: source.id,
              number: index + 1,
              title: source.title,
              url: source.url,
              label: source.publisher,
              excerpt: source.summary,
            }))}
            emptyText="Chưa có nguồn tư liệu."
          />
        )}
      </article>
      {turns.length > 0 && (
        <div className="site-qa-turns" aria-live="polite">
          {turns.map(({ question, answer }, index) => (
            <article className="site-qa-card" key={index}>
              <p>
                <strong>Bạn</strong> {question}
              </p>
              <p>
                <strong>Trợ lý di sản</strong> {answer}
              </p>
            </article>
          ))}
        </div>
      )}
      <FollowUp
        onSend={async (question) => {
          const followUps = [
            ...turns,
            { question, answer: answerFromPreview(question, heritage) },
          ];
          savePreviewRun({ ...run, followUps });
          setTurns(followUps);
        }}
      />
    </HeritageAnswer>
  );
}

function ProcessingSteps({ state }: { state: ApiRunState }) {
  const sectionId = useId();
  const steps = Object.entries(state.steps?.items || {});
  if (!steps.length) return null;
  const labels = new Map([
    ["experts_done", "Hoàn tất phân tích"],
    ["finish", "Hoàn tất lượt hỏi"],
    ...(state.workflow?.stages.map(({ id, title }): [string, string] => [
      id,
      title,
    ]) || []),
  ]);
  const statuses: Record<string, string> = {
    ...executionLabels,
    completed: "Hoàn tất",
    waiting: "Đang chờ",
    skipped: "Bỏ qua",
  };
  const completed = steps.filter(
    ([, step]) => step.status === "completed",
  ).length;
  return (
    <section
      className="site-qa-card site-qa-processing"
      aria-labelledby={sectionId}
    >
      <h2 id={sectionId}>Tiến độ xử lý</h2>
      <p>
        {completed}/{steps.length} bước đã hoàn tất
      </p>
      <details>
        <summary>Chi tiết xử lý</summary>
        <ol>
          {steps.map(([id, step]) => {
            const payload = step.payload as { summary?: unknown } | undefined;
            const status = String(step.status || "waiting");
            return (
              <li key={id}>
                <strong>{labels.get(id) || id}</strong>
                <small>{statuses[status] || status}</small>
                {typeof payload?.summary === "string" && (
                  <p>{payload.summary}</p>
                )}
              </li>
            );
          })}
        </ol>
      </details>
    </section>
  );
}

export function ApiHeritageAnswer({
  runId,
  conversationId,
  imageName,
}: {
  runId: string;
  conversationId: string;
  imageName?: string;
}) {
  const app = useApp();
  const navigate = useNavigate();
  const { state, refresh, draft } = useRunDetail(runId);
  const [image, setImage] = useState<string>();
  const activeRun = state.run;
  const assetId = activeRun?.asset_id;
  const intent = useRef<{ question: string; key: string } | null>(null);
  useEffect(() => {
    if (!assetId) return;
    const controller = new AbortController();
    let url: string | undefined;
    void app.api
      .assetContent(assetId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImage(url);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [app.api, assetId]);

  if (app.restoringIdentity)
    return <StatusCard kind="loading" title="Đang mở lượt hỏi…" />;
  if (!app.apiSession)
    return (
      <EmptyState title="Cần đăng nhập để xem lượt hỏi">
        <Link
          className="button primary"
          to="/dang-nhap"
          state={{ from: heritageAnswerUrl(runId, conversationId) }}
        >
          Đăng nhập
        </Link>
      </EmptyState>
    );
  if (state.loading)
    return <StatusCard kind="loading" title="Đang tải lượt hỏi…" />;
  if (!activeRun)
    return (
      <StatusCard kind="error" title="Không tải được lượt hỏi">
        {state.error}{" "}
        <Button tone="secondary" onClick={() => void refresh()}>
          Thử lại
        </Button>
      </StatusCard>
    );

  const settled = isExecutionSettled(activeRun.execution_status);
  const answer = state.result?.final_response;
  const awaitingInput = activeRun.execution_status === "awaiting_input";
  const gate = evaluateRunModelMode(app.capabilities, {
    allowLiveModelCalls: app.allowLiveModelCalls,
    liveModelConsent: app.liveModelConsent,
  });
  const maxLength = app.capabilities?.max_question_characters || 3000;
  const resultUrl = (id: string) => heritageAnswerUrl(id, conversationId);
  async function followUp(question: string) {
    if (!activeRun || !gate.allowed) return;
    const context = conversationId
      ? ""
      : `Câu hỏi trước: ${activeRun.question.slice(0, 300)}\nCâu trả lời trước: ${answer?.slice(0, 500) || ""}\n\n`;
    const text = context
      ? `${context.slice(0, Math.max(0, maxLength - question.length - 18))}Câu hỏi tiếp: ${question}`.slice(
          0,
          maxLength,
        )
      : question;
    if (intent.current?.question !== question)
      intent.current = { question, key: createIdempotencyKey("follow-up") };
    const next = await app.api.createRun(
      {
        asset_id: activeRun.asset_id,
        question: text,
        audience: activeRun.audience === "student" ? "student" : "tourist",
        profile: "default",
        ...(conversationId
          ? { conversation_id: conversationId }
          : { parent_run_id: activeRun.run_id }),
      },
      intent.current.key,
    );
    navigate(resultUrl(next.run_id), {
      state: { previous: activeRun.run_id, imageName },
    });
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  return (
    <HeritageAnswer
      question={activeRun.question}
      image={image}
      imageName={imageName}
      details={<ProcessingSteps state={state} />}
    >
      <article className="site-qa-card site-qa-answer-card" aria-live="polite">
        <div className="site-qa-assistant">
          <span>
            <MessageSquareText size={19} /> Trợ lý di sản
          </span>
          <small>
            {executionLabels[activeRun.execution_status]}
            {activeRun.model_mode === "demo" ? " · Mô phỏng" : ""}
          </small>
        </div>
        {state.error && (
          <p className="site-qa-error" role="alert">
            {state.error}{" "}
            <Button tone="secondary" onClick={() => void refresh()}>
              Thử lại
            </Button>
          </p>
        )}
        {answer ? (
          <>
            <h2>Câu trả lời</h2>
            <Markdown>{answer}</Markdown>
          </>
        ) : draft ? (
          <>
            <h2>Bản nháp trực tiếp</h2>
            <p className="heritage-qa-live-draft" aria-live="off">
              {draft}
            </p>
          </>
        ) : (
          <StatusCard
            kind={settled ? "warning" : "loading"}
            title={
              awaitingInput
                ? "Cần thông tin bổ sung"
                : settled
                  ? "Chưa có câu trả lời"
                  : "Đang xử lý câu hỏi…"
            }
          >
            {activeRun.error_type}
          </StatusCard>
        )}
        <div className="button-row answer-actions">
          <SaveAnswerButton
            runId={runId}
            saved={activeRun.bookmarked}
            onChange={refresh}
          />
          <Link className="button secondary" to={`/chat/runs/${runId}`}>
            Chi tiết lượt hỏi
          </Link>
        </div>
        {state.sources.length > 0 && (
          <SourceReferences
            sources={state.sources.map((source) => ({
              id: source.source_id,
              anchorId: "source-" + source.source_id,
              number: source.number,
              title: source.title,
              url: source.url,
              label: source.type,
              excerpt: source.snippet,
            }))}
            emptyText="Chưa có nguồn hỗ trợ."
          />
        )}
        {state.result && <EvidencePanel result={state.result} />}
      </article>
      {awaitingInput && state.result && (
        <ClarificationForm
          runId={runId}
          result={state.result}
          resultUrl={resultUrl}
        />
      )}
      {settled && !awaitingInput && answer && (
        <>
          {!gate.allowed && <p className="site-qa-error">{gate.message}</p>}
          <FollowUp
            maxLength={maxLength}
            disabled={!gate.allowed}
            onSend={followUp}
          />
        </>
      )}
    </HeritageAnswer>
  );
}
