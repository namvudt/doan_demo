import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Archive,
  Landmark,
  MessageSquareText,
  SearchCheck,
  X,
} from "lucide-react";
import {
  ApiError,
  createIdempotencyKey,
  evaluateRunModelMode,
} from "../../../api/contracts";
import type { AssetView, PreflightView, RunView } from "../../../api/schema";
import { useApp } from "../../../app/AppContext";
import { usePreview } from "../../../preview/PreviewProvider";
import {
  readPreviewRuns,
  savePreviewRun,
} from "../../../preview/heritageQARuns";
import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { Field, StatusCard } from "../../../ui/Ui";
import { useHeritageRecord } from "../../../ui/useHeritageCatalog";
import { ChatComposer } from "../components/ChatComposer";
import { HeritageQuestionForm } from "../components/HeritageQuestionForm";
import { ConversationHistory } from "../components/ConversationHistory";
import { FollowUpComposer } from "../components/FollowUpComposer";
import { LiveModelConsent } from "../components/LiveModelConsent";
import { useHeritageChat } from "../hooks/useHeritageChat";
import type { PreviewRun } from "../types/heritageQA.types";
import { executionLabels } from "../runLabels";
import {
  answerFromPreview,
  heritageAnswerUrl,
  publicSuggestions,
} from "../publicQuestions";
import "../styles/heritageQA.css";

type FormOptions = {
  publicSite?: boolean;
  onPreviewAttachment?: (id: string, file: File | null) => void;
};

function PreviewChat({ publicSite = false, onPreviewAttachment }: FormOptions) {
  const preview = usePreview();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const heritage = preview.heritages.find((item) =>
    params.has("heritage")
      ? item.id === params.get("heritage")
      : publicSite && item.slug === "thap-rua",
  );
  const suggestedQuestion =
    heritage && (!publicSite || params.has("heritage"))
      ? `Hãy giới thiệu những thông tin có căn cứ về ${heritage.name}.`
      : publicSite && heritage
        ? "Đây là di tích nào? Công trình được xây dựng khi nào và có ý nghĩa gì với Hà Nội?"
        : "";
  const [question, setQuestion] = useState(suggestedQuestion);
  const [file, setFile] = useState<File | null>(null);
  const [useSample, setUseSample] = useState(true);
  const [busy, setBusy] = useState(false);
  const previewTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(previewTimer.current), []);
  const [fileUrl, setFileUrl] = useState<string>();
  useEffect(() => {
    if (!file) {
      setFileUrl(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setFileUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const linkedHeritage =
    publicSite && (file || !useSample) ? undefined : heritage;
  const previewUrl = fileUrl || linkedHeritage?.media[0]?.url;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!question.trim() || previewTimer.current !== undefined) return;
    setBusy(true);
    previewTimer.current = window.setTimeout(() => {
      const sources = linkedHeritage
        ? preview.contentSources.filter((source) =>
            linkedHeritage.sourceIds.includes(source.id),
          )
        : [];
      const evidence = heritage
        ? `${heritage.introduction}${heritage.history ? `\n\n${heritage.history}` : ""}`
        : "Ảnh và câu hỏi này chưa liên kết với hồ sơ minh họa. UI Preview không thực sự phân tích ảnh hoặc gọi mô hình.";
      const answer = publicSite
        ? /^Đây là di tích nào/.test(question) && linkedHeritage
          ? linkedHeritage.introduction
          : answerFromPreview(question, linkedHeritage)
        : `> **Kết quả mô phỏng — không phải phân tích AI thật**\n\n${evidence}\n\n${sources.length ? `Nguồn metadata minh họa: ${sources.map((source) => `[${source.title}](${source.url})`).join(", ")}.` : "Chưa có nguồn metadata để đối chiếu."}`;
      const run: PreviewRun = {
        id: `preview-${crypto.randomUUID()}`,
        question: question.trim(),
        answer,
        heritageId: linkedHeritage?.id,
        imageName: file?.name || linkedHeritage?.media[0]?.alt,
        createdAt: new Date().toISOString(),
        status: sources.length ? "reviewed" : "insufficient_evidence",
        stages: [
          {
            id: "scope",
            title: "Kiểm tra đầu vào",
            status: "completed",
            summary: "Đầu vào mô phỏng hợp lệ.",
          },
          {
            id: "coordinate",
            title: "Lập kế hoạch",
            status: "completed",
            summary: "Đã tạo kế hoạch mô phỏng.",
          },
          {
            id: "visual",
            title: "Quan sát ảnh",
            status: file || heritage?.media.length ? "completed" : "skipped",
            summary:
              file || heritage?.media.length
                ? "Không phân tích thật; chỉ ghi nhận có ảnh."
                : "Không có ảnh.",
          },
          {
            id: "knowledge",
            title: "Tra cứu tư liệu",
            status: sources.length ? "completed" : "skipped",
            summary: sources.length
              ? "Dùng metadata fixture được liên kết."
              : "Không có nguồn liên kết.",
          },
          {
            id: "aggregate",
            title: "Tổng hợp bản nháp",
            status: "completed",
            summary: "Tổng hợp dữ liệu Preview.",
          },
          {
            id: "judge",
            title: "Đánh giá câu trả lời",
            status: sources.length ? "completed" : "skipped",
            summary: sources.length
              ? "Đánh giá mô phỏng."
              : "Chưa đủ chứng cứ.",
          },
        ],
      };
      savePreviewRun(run);
      previewTimer.current = undefined;
      setBusy(false);
      if (publicSite) {
        onPreviewAttachment?.(run.id, file);
        navigate(heritageAnswerUrl(run.id), { state: { run } });
        window.scrollTo({ top: 0, behavior: "instant" });
      } else {
        navigate(`/chat/runs/${run.id}`);
      }
    }, 650);
  };
  if (publicSite) {
    return (
      <HeritageQuestionForm
        question={question}
        onQuestionChange={setQuestion}
        onSubmit={submit}
        imageUrl={previewUrl}
        imageName={
          file?.name ||
          (linkedHeritage?.media.length
            ? `${linkedHeritage.name} · ảnh mẫu`
            : undefined)
        }
        onFileChange={(next) => {
          setFile(next);
          setUseSample(false);
          if (question === suggestedQuestion) setQuestion("");
        }}
        onRemoveImage={() => {
          setFile(null);
          setUseSample(false);
        }}
        sourceControl={
          heritage?.media.length && !useSample ? (
            <Button
              type="button"
              tone="secondary"
              disabled={busy}
              onClick={() => {
                setFile(null);
                setUseSample(true);
              }}
            >
              Dùng ảnh mẫu
            </Button>
          ) : undefined
        }
        notice="UI Preview dùng hồ sơ minh họa để trả lời."
        busy={busy}
        suggestions={publicSuggestions}
      />
    );
  }
  const recentRuns = readPreviewRuns();
  return (
    <ConversationHistory
      modeLabel="UI Preview"
      historyCount={recentRuns.length}
      history={
        recentRuns.length ? (
          <div className="history-list">
            {recentRuns.map((run) => (
              <Link to={`/chat/runs/${run.id}`} key={run.id}>
                <MessageSquareText size={17} />
                <span>
                  <strong>{run.question}</strong>
                  <small>
                    {new Date(run.createdAt).toLocaleString("vi-VN")}
                  </small>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Chưa có câu hỏi"
            icon={<MessageSquareText size={26} />}
          >
            Những cuộc khám phá trong tab này sẽ xuất hiện ở đây.
          </EmptyState>
        )
      }
    >
      <header className="chat-welcome">
        <span className="chat-welcome-mark" aria-hidden="true">
          <Landmark size={30} />
        </span>
        <span className="eyebrow">BẮT ĐẦU TỪ ĐIỀU BẠN TÒ MÒ</span>
        <h1>Khám phá di sản cùng AI</h1>
        <p>
          Thêm ảnh, đặt câu hỏi và tìm hiểu câu chuyện phía sau những điều bạn
          nhìn thấy.
        </p>
      </header>
      <ChatComposer
        question={question}
        onQuestionChange={setQuestion}
        onSubmit={submit}
        questionLabel="Bạn muốn tìm hiểu điều gì?"
        placeholder="Ví dụ: Những chi tiết kiến trúc nào có thể quan sát trong ảnh?"
        imageUrl={previewUrl}
        imageName={
          file?.name ||
          (heritage ? `${heritage.name} · ảnh minh họa` : undefined)
        }
        imageHint="JPEG, PNG, WebP · tối đa 10 MB"
        onFileChange={setFile}
        onRemoveImage={file ? () => setFile(null) : undefined}
        busy={busy}
        submitLabel="Khám phá"
        busyLabel="Đang mô phỏng…"
        notice="UI Preview mô phỏng trải nghiệm, không gọi AI thật và không lưu lên máy chủ."
        context={
          heritage ? (
            <div className="context-chip">
              <Landmark size={16} />
              <span>
                <small>Đang khám phá</small>
                <strong>{heritage.name}</strong>
              </span>
              <Link to="/chat" aria-label="Bỏ ngữ cảnh">
                <X size={16} />
              </Link>
            </div>
          ) : undefined
        }
        suggestions={[
          "Mô tả chi tiết nhìn thấy trong ảnh",
          "Thông tin nào cần kiểm chứng thêm?",
          "Các nguồn nào đang hỗ trợ câu trả lời?",
        ]}
      />
      <p className="chat-grounding-note">
        <SearchCheck size={15} /> Luôn xem trạng thái đánh giá và nguồn trước
        khi sử dụng câu trả lời.
      </p>
    </ConversationHistory>
  );
}

function ApiChat({ publicSite = false }: { publicSite?: boolean }) {
  const app = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const heritageId = params.get("heritage") || "";
  const heritage = useHeritageRecord(heritageId || undefined);
  const [dismissedHeritage, setDismissedHeritage] = useState("");
  const [heritageImageLoading, setHeritageImageLoading] = useState(false);
  const [question, setQuestion] = useState("");
  const [locationHint, setLocationHint] = useState("");
  const [audience, setAudience] = useState<"tourist" | "student">("tourist");
  const [file, setFile] = useState<File | null>(null);
  const [selectedSample, setSelectedSample] = useState(
    params.get("sample") ||
      (publicSite &&
      !heritageId &&
      app.apiSamples.some(({ sample_id }) => sample_id === "ho_guom")
        ? "ho_guom"
        : ""),
  );
  const [asset, setAsset] = useState<AssetView | null>(null);
  const [imageUrl, setImageUrl] = useState<string>();
  const [runs, setRuns] = useState<RunView[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [error, setError] = useState("");
  const [preflight, setPreflight] = useState<PreflightView | null>(null);
  const [checking, setChecking] = useState(false);
  const chat = useHeritageChat();
  const { conversationSupported, selectedConversation } = chat;
  const createIntent = useRef<{ fingerprint: string; key: string } | null>(
    null,
  );
  const publicConversation = useRef("");
  const publicSubmit = useRef(false);
  const gate = evaluateRunModelMode(app.capabilities, {
    allowLiveModelCalls: app.allowLiveModelCalls,
    liveModelConsent: app.liveModelConsent,
  });

  const historyGeneration = useRef(0);
  const loadRuns = useCallback(async () => {
    const generation = ++historyGeneration.current;
    if (publicSite || !app.apiSession) return setRuns([]);
    setHistoryError("");
    try {
      const page = await app.api.runs({ limit: 12 });
      if (generation === historyGeneration.current) setRuns(page.items);
    } catch (reason) {
      if (generation === historyGeneration.current)
        setHistoryError(
          reason instanceof Error ? reason.message : "Không tải được lịch sử.",
        );
    }
  }, [app.api, app.apiSession, publicSite]);
  useEffect(() => {
    void loadRuns();
    return () => {
      historyGeneration.current += 1;
    };
  }, [loadRuns]);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const sessionId = app.apiSession?.session_id;
  useEffect(() => {
    if (!selectedSample || !sessionId) {
      setSampleLoading(false);
      return;
    }
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setSampleLoading(true);
    setError("");
    void (async () => {
      try {
        const selectedAsset = await app.api.useSample(
          selectedSample,
          controller.signal,
        );
        const blob = await app.api.assetContent(
          selectedAsset.asset_id,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setAsset(selectedAsset);
        setImageUrl(objectUrl);
      } catch (reason) {
        if (!controller.signal.aborted) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Không tải được ảnh mẫu. Hãy chọn lại hoặc tải ảnh của bạn.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setSampleLoading(false);
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [app.api, selectedSample, sessionId]);

  const importCatalogImage =
    app.capabilities?.features?.heritage_asset_import === true;
  const heritageMedia = heritage.record?.media[0];
  const activeHeritage = Boolean(
    heritageId && dismissedHeritage !== heritageId && !selectedSample && !file,
  );
  useEffect(() => {
    if (
      !activeHeritage ||
      !importCatalogImage ||
      !heritageMedia ||
      !sessionId
    ) {
      setHeritageImageLoading(false);
      return;
    }
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setHeritageImageLoading(true);
    setAsset(null);
    setImageUrl(undefined);
    setError("");
    void (async () => {
      try {
        const selectedAsset = await app.api.useHeritageMedia(
          heritageId,
          heritageMedia.media_id,
          controller.signal,
        );
        const blob = await app.api.assetContent(
          selectedAsset.asset_id,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setAsset(selectedAsset);
        setImageUrl(objectUrl);
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Không tải được ảnh di sản. Hãy chọn ảnh khác.",
          );
      } finally {
        if (!controller.signal.aborted) setHeritageImageLoading(false);
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [
    app.api,
    activeHeritage,
    importCatalogImage,
    heritageId,
    heritageMedia,
    sessionId,
  ]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (publicSite && publicSubmit.current) return;
    setError("");
    if (!app.apiSession)
      return navigate("/login", {
        state: { from: `/chat${params.size ? `?${params}` : ""}` },
      });
    if (!gate.allowed) return setError(gate.message);
    if (!question.trim()) return setError("Hãy nhập câu hỏi.");
    if (sampleLoading || heritageImageLoading) return;
    if (!asset && !file && !selectedSample)
      return setError("Hãy tải ảnh hoặc chọn sample thật từ backend.");
    if (publicSite) publicSubmit.current = true;
    setLoading(true);
    try {
      let activeAsset = asset;
      if (!activeAsset && file) activeAsset = await app.api.uploadAsset(file);
      if (!activeAsset && selectedSample)
        activeAsset = await app.api.useSample(selectedSample);
      if (!activeAsset) throw new Error("Không tạo được asset.");
      setAsset(activeAsset);
      if (
        publicSite &&
        conversationSupported &&
        !selectedConversation &&
        !publicConversation.current
      ) {
        const conversation = await app.product.createConversation(
          question.trim().slice(0, 160),
          false,
        );
        publicConversation.current = conversation.conversation_id;
      }
      const conversationId = conversationSupported
        ? selectedConversation || publicConversation.current
        : "";
      const fingerprint = JSON.stringify({
        asset_id: activeAsset.asset_id,
        question: question.trim(),
        audience,
        conversation_id: conversationId,
        heritage_id:
          activeHeritage &&
          app.capabilities?.features?.content_editorial &&
          app.capabilities?.accuracy?.enabled
            ? heritageId
            : "",
        location_hint: app.capabilities?.accuracy?.enabled
          ? locationHint.trim()
          : "",
      });
      if (createIntent.current?.fingerprint !== fingerprint) {
        createIntent.current = {
          fingerprint,
          key: createIdempotencyKey("create-run"),
        };
      }
      const run = await app.api.createRun(
        {
          asset_id: activeAsset.asset_id,
          question: question.trim(),
          audience,
          profile: "default",
          ...(conversationId ? { conversation_id: conversationId } : {}),
          ...(activeHeritage &&
          heritageId &&
          app.capabilities?.features?.content_editorial &&
          app.capabilities?.accuracy?.enabled
            ? { heritage_id: heritageId }
            : {}),
          ...(app.capabilities?.accuracy?.enabled && locationHint.trim()
            ? {
                location_hint: {
                  name: locationHint.trim(),
                  provenance: "user" as const,
                },
              }
            : {}),
        },
        createIntent.current.key,
      );
      createIntent.current = null;
      if (publicSite) {
        navigate(heritageAnswerUrl(run.run_id, conversationId), {
          state: {
            imageName:
              file?.name ||
              (selectedSample &&
                app.apiSamples.find(
                  ({ sample_id }) => sample_id === selectedSample,
                )?.title) ||
              heritage.record?.name,
          },
        });
        window.scrollTo({ top: 0, behavior: "instant" });
      } else {
        navigate(`/chat/runs/${run.run_id}`);
      }
    } catch (reason) {
      const apiError = reason instanceof ApiError ? reason : null;
      setError(
        `${reason instanceof Error ? reason.message : "Không thể tạo run."}${apiError?.requestId ? ` · Request ID: ${apiError.requestId}` : ""}`,
      );
    } finally {
      publicSubmit.current = false;
      setLoading(false);
    }
  };

  const checkReadiness = async () => {
    setChecking(true);
    setError("");
    try {
      setPreflight(await app.api.preflight({}));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không kiểm tra được readiness.",
      );
    } finally {
      setChecking(false);
    }
  };

  if (!app.apiSession && app.capabilitiesError)
    return (
      <div className={publicSite ? undefined : "page-shell"}>
        <StatusCard kind="error" title="Không kết nối được dịch vụ hỏi đáp">
          {app.capabilitiesError}{" "}
          <Button
            tone="secondary"
            onClick={() => void app.refreshCapabilities()}
          >
            Thử lại
          </Button>
        </StatusCard>
      </div>
    );
  if (publicSite && !app.apiSession)
    return (
      <EmptyState
        title="Đăng nhập để gửi câu hỏi"
        icon={<MessageSquareText size={28} />}
      >
        <Link
          className="button primary"
          to="/dang-nhap"
          state={{ from: `/hoi-dap${params.size ? `?${params}` : ""}` }}
        >
          Đăng nhập
        </Link>{" "}
        <Link
          className="button secondary"
          to="/dang-nhap?khach"
          state={{ from: `/hoi-dap${params.size ? `?${params}` : ""}` }}
        >
          Tiếp tục với tư cách khách
        </Link>
      </EmptyState>
    );
  if (!app.apiSession)
    return (
      <div className="page-shell">
        <header className="page-heading">
          <div>
            <span className="eyebrow">API INTEGRATION</span>
            <h1>Hỏi đáp hình ảnh</h1>
          </div>
        </header>
        <EmptyState title="Cần một phiên khách" icon={<Archive size={28} />}>
          Tạo hoặc gắn guest access token để sở hữu asset và run.{" "}
          <Link
            to="/login"
            state={{ from: `/chat${params.size ? `?${params}` : ""}` }}
          >
            Truy cập phiên khách
          </Link>
          .
        </EmptyState>
      </div>
    );
  const QuestionForm = publicSite ? HeritageQuestionForm : ChatComposer;
  const wrap = (children: React.ReactNode) =>
    publicSite ? (
      children
    ) : (
      <ConversationHistory
        modeLabel={
          app.capabilities?.model_mode === "live" ? "AI thật" : "Demo API"
        }
        historyCount={runs.length}
        onRefreshHistory={() => void loadRuns()}
        history={
          historyError ? (
            <StatusCard kind="error" title="Không tải được lịch sử hỏi đáp">
              {historyError}
            </StatusCard>
          ) : runs.length ? (
            <div className="history-list">
              {runs.map((run) => (
                <Link to={`/chat/runs/${run.run_id}`} key={run.run_id}>
                  <span className={`status-dot ${run.execution_status}`} />
                  <span>
                    <strong>{run.question}</strong>
                    <small>
                      {executionLabels[run.execution_status]} ·{" "}
                      {new Date(run.created_at).toLocaleString("vi-VN")}
                    </small>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Chưa có câu hỏi"
              icon={<MessageSquareText size={26} />}
            >
              Các câu hỏi thuộc phiên hiện tại sẽ xuất hiện ở đây.
            </EmptyState>
          )
        }
      >
        {children}
      </ConversationHistory>
    );
  return wrap(
    <>
      {!publicSite && (
        <header className="chat-welcome">
          <span className="chat-welcome-mark" aria-hidden="true">
            <Landmark size={30} />
          </span>
          <span className="eyebrow">BẮT ĐẦU TỪ ĐIỀU BẠN TÒ MÒ</span>
          <h1>Khám phá di sản cùng AI</h1>
          <p>
            Thêm ảnh của bạn hoặc chọn một ảnh mẫu. Đặt câu hỏi và theo dõi
            nguồn hỗ trợ cho câu trả lời.
          </p>
        </header>
      )}
      <div className="chat-notices">
        <LiveModelConsent />
        {!gate.allowed && (
          <StatusCard
            kind={
              gate.code === "LIVE_MODEL_CONSENT_REQUIRED" ? "warning" : "error"
            }
            title="Chưa thể gửi câu hỏi"
          >
            {app.capabilitiesError || gate.message}
          </StatusCard>
        )}
        {app.capabilities && !conversationSupported && (
          <StatusCard
            kind="warning"
            title="Backend chưa hỗ trợ lịch sử hội thoại"
          />
        )}
        {app.apiSamplesError && (
          <StatusCard kind="error" title="Không tải được ảnh mẫu">
            {app.apiSamplesError}{" "}
            <Button
              tone="secondary"
              onClick={() => void app.refreshApiSamples()}
            >
              Thử lại
            </Button>
          </StatusCard>
        )}
        {preflight && (
          <StatusCard
            kind={preflight.ready ? "success" : "warning"}
            title={
              preflight.ready
                ? "Hệ thống sẵn sàng"
                : "Hệ thống cần được kiểm tra"
            }
          >
            <p>
              {preflight.ready
                ? "Các thành phần xử lý đã sẵn sàng. Kiểm tra này chưa xác nhận quota cho tác vụ AI."
                : "Một số thành phần xử lý chưa sẵn sàng. Hãy kiểm tra lại trước khi gửi."}
            </p>
            <details className="chat-readiness-details">
              <summary>Thông tin kết nối</summary>
              {preflight.roles
                .map(
                  (role) =>
                    `${role.role}: ${role.ready ? "ready" : role.error_code || "not ready"}`,
                )
                .join(" · ")}
            </details>
          </StatusCard>
        )}
        {heritageId && activeHeritage && (
          <StatusCard
            kind={heritage.loading || heritageImageLoading ? "loading" : "info"}
            title={
              heritageImageLoading
                ? "Đang chuẩn bị ảnh di sản…"
                : asset && importCatalogImage
                  ? "Đã chọn ảnh từ hồ sơ di sản"
                  : "Chọn ảnh cho câu hỏi này"
            }
          >
            {heritage.error ||
              (asset && importCatalogImage
                ? `Ảnh ${heritage.record?.name || "di sản"} đã được gắn vào phiên của bạn. Hãy nhập câu hỏi để bắt đầu. Nguồn metadata trong hồ sơ chưa được dùng làm bằng chứng RAG.`
                : "Hãy chọn hoặc tải ảnh và viết đầy đủ nội dung bạn muốn hỏi.")}
          </StatusCard>
        )}
      </div>
      <QuestionForm
        question={question}
        onQuestionChange={setQuestion}
        onSubmit={submit}
        questionLabel="Câu hỏi"
        maxLength={app.capabilities?.max_question_characters || 4000}
        imageUrl={imageUrl}
        imageName={
          file?.name ||
          app.apiSamples.find((sample) => sample.sample_id === selectedSample)
            ?.title ||
          (activeHeritage && asset ? heritage.record?.name : undefined) ||
          (asset ? "Ảnh đã sẵn sàng" : undefined)
        }
        imageAlt="Ảnh tải lên"
        imageBusy={sampleLoading || heritageImageLoading}
        imageHint={`JPEG, PNG, WebP · tối đa ${app.capabilities ? Math.round(app.capabilities.max_upload_bytes / 1_048_576) : "?"} MB`}
        maxUploadBytes={app.capabilities?.max_upload_bytes}
        context={
          <>
            <FollowUpComposer
              chat={chat}
              loading={loading}
              publicSite={publicSite}
            />
            {app.capabilities?.accuracy?.enabled ? (
              <details className="chat-readiness-details">
                <summary>Gợi ý địa điểm (tùy chọn)</summary>
                <Field label="Địa điểm bạn nghĩ tới">
                  <input
                    aria-label="Địa điểm bạn nghĩ tới"
                    maxLength={200}
                    value={locationHint}
                    disabled={loading}
                    onChange={(event) => setLocationHint(event.target.value)}
                    placeholder="Có thể để trống để nhận diện từ ảnh"
                  />
                </Field>
                <small>
                  Được gửi như gợi ý từ bạn, không phải đáp án hoặc bằng chứng
                  đã xác minh.
                </small>
              </details>
            ) : null}
          </>
        }
        onFileChange={(nextFile) => {
          setDismissedHeritage(heritageId);
          setFile(nextFile);
          setAsset(null);
          setSelectedSample("");
          setImageUrl(undefined);
          setError("");
        }}
        onRemoveImage={() => {
          setDismissedHeritage(heritageId);
          setFile(null);
          setSelectedSample("");
          setAsset(null);
          setImageUrl(undefined);
          setError("");
        }}
        sourceControl={
          <Field label="Ảnh mẫu từ hệ thống">
            <select
              value={selectedSample}
              disabled={loading || app.apiSamplesLoading}
              onChange={(event) => {
                setDismissedHeritage(heritageId);
                setSelectedSample(event.target.value);
                setFile(null);
                setAsset(null);
                setImageUrl(undefined);
                setError("");
              }}
            >
              <option value="">Chọn ảnh mẫu…</option>
              {app.apiSamples.map((sample) => (
                <option value={sample.sample_id} key={sample.sample_id}>
                  {sample.title}
                </option>
              ))}
            </select>
          </Field>
        }
        audience={{ value: audience, onChange: setAudience }}
        error={error}
        busy={loading}
        disabled={
          sampleLoading ||
          heritageImageLoading ||
          !gate.allowed ||
          (!asset && !file && !selectedSample)
        }
        submitLabel="Gửi câu hỏi"
        busyLabel="Đang gửi…"
        notice={
          app.capabilities?.model_mode === "live"
            ? "Ảnh và câu hỏi được gửi tới AI theo cấu hình hệ thống; mỗi tác vụ có thể phát sinh chi phí."
            : "Chế độ demo trả kết quả mô phỏng; ảnh và câu hỏi được gửi tới máy chủ."
        }
        auxiliaryAction={
          <Button
            type="button"
            tone="secondary"
            onClick={checkReadiness}
            disabled={checking || loading}
          >
            {checking ? "Đang kiểm tra…" : "Kiểm tra sẵn sàng"}
          </Button>
        }
        suggestions={
          publicSite
            ? publicSuggestions
            : [
                "Những chi tiết kiến trúc nào có thể quan sát trong ảnh?",
                "Thông tin nào về địa điểm này cần kiểm chứng thêm?",
                "Hãy giải thích ngắn gọn cho người lần đầu tìm hiểu.",
              ]
        }
      />
      {!publicSite && (
        <p className="chat-grounding-note">
          <SearchCheck size={15} /> Đối chiếu mức độ kiểm chứng và nguồn hỗ trợ
          trước khi sử dụng câu trả lời.
        </p>
      )}
    </>,
  );
}

export function HeritageQAForm({
  publicSite = false,
  onPreviewAttachment,
}: FormOptions) {
  const app = useApp();
  return app.mode === "preview" ? (
    <PreviewChat
      publicSite={publicSite}
      onPreviewAttachment={onPreviewAttachment}
    />
  ) : (
    <ApiChat publicSite={publicSite} />
  );
}
