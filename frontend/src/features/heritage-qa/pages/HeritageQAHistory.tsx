import { ArrowLeft, ChevronRight, History } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../../api/contracts";
import type { ProductApi } from "../../../api/product";
import { useApp } from "../../../app/AppContext";
import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { readPreviewRuns } from "../../../preview/heritageQARuns";
import { Markdown } from "../../../ui/Markdown";
import { StatusCard } from "../../../ui/Ui";
import { heritageAnswerUrl } from "../publicQuestions";
import "../styles/publicQA.css";

const historyPath = "/hoi-dap/lich-su";

type HistoryMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  runUrl?: string;
};

type HistoryView =
  | { kind: "list"; items: Array<{ id: string; title: string }> }
  | { kind: "conversation"; title: string; messages: HistoryMessage[] };

type HistoryResponse =
  | { key: string; view: HistoryView }
  | { key: string; error: "missing" | "unavailable" };

async function readPages<T>(
  fetchPage: (offset: number) => Promise<{ items: T[]; total: number }>,
  identify: (item: T) => string,
) {
  const records = new Map<string, T>();
  let offset = 0;
  while (true) {
    const page = await fetchPage(offset);
    for (const item of page.items) records.set(identify(item), item);
    offset += page.items.length;
    if (!page.items.length || offset >= page.total)
      return [...records.values()];
  }
}

async function loadHistory(
  product: ProductApi,
  conversationId: string | undefined,
  signal: AbortSignal,
): Promise<HistoryView> {
  if (!conversationId) {
    const conversations = await readPages(
      (offset) => product.conversations(signal, offset),
      ({ conversation_id }) => conversation_id,
    );
    return {
      kind: "list",
      items: conversations.map(({ conversation_id, title }) => ({
        id: conversation_id,
        title,
      })),
    };
  }

  const [conversation, messages] = await Promise.all([
    product.conversation(conversationId, signal),
    readPages(
      (offset) => product.messages(conversationId, signal, offset),
      ({ message_id }) => message_id,
    ),
  ]);
  return {
    kind: "conversation",
    title: conversation.title,
    messages: messages.map(({ message_id, role, content, run_id }) => ({
      id: message_id,
      role,
      content,
      runUrl:
        role === "assistant"
          ? heritageAnswerUrl(run_id, conversationId)
          : undefined,
    })),
  };
}

function previewHistory(conversationId?: string): HistoryView | undefined {
  const runs = readPreviewRuns();
  if (!conversationId)
    return {
      kind: "list",
      items: runs.map(({ id, question }) => ({
        id,
        title: question.slice(0, 160),
      })),
    };

  const run = runs.find(({ id }) => id === conversationId);
  if (!run) return;
  const turns = [
    { question: run.question, answer: run.answer },
    ...(run.followUps ?? []),
  ];
  return {
    kind: "conversation",
    title: run.question.slice(0, 160),
    messages: turns.flatMap<HistoryMessage>(({ question, answer }, index) => [
      { id: `${index}-user`, role: "user", content: question },
      {
        id: `${index}-assistant`,
        role: "assistant",
        content: answer,
        runUrl: index === 0 ? heritageAnswerUrl(run.id) : undefined,
      },
    ]),
  };
}

function HistoryContent({ view }: { view: HistoryView }) {
  if (view.kind === "list") {
    if (!view.items.length)
      return (
        <EmptyState
          icon={<History size={26} />}
          title="Chưa có cuộc trò chuyện"
        >
          Những cuộc trò chuyện của bạn sẽ xuất hiện ở đây sau khi gửi câu hỏi.
        </EmptyState>
      );
    return (
      <ul
        className="site-qa-history-list site-qa-card"
        aria-label="Các cuộc trò chuyện"
      >
        {view.items.map(({ id, title }) => (
          <li key={id}>
            <Link to={`${historyPath}/${encodeURIComponent(id)}`}>
              <span>{title}</span>
              <ChevronRight size={17} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  if (!view.messages.length)
    return (
      <EmptyState title="Cuộc trò chuyện này chưa có tin nhắn">
        Tin nhắn sẽ xuất hiện tại đây khi có câu hỏi được gửi.
      </EmptyState>
    );
  return (
    <ol
      className="site-qa-transcript"
      aria-label="Tin nhắn trong cuộc trò chuyện"
    >
      {view.messages.map((message) => (
        <li
          key={message.id}
          className="site-qa-history-message site-qa-card"
          data-author={message.role}
        >
          <strong>{message.role === "user" ? "Bạn" : "Trợ lý di sản"}</strong>
          {message.role === "user" ? (
            <p>{message.content}</p>
          ) : (
            <Markdown>{message.content}</Markdown>
          )}
          {message.runUrl && (
            <Link className="site-qa-history-run-link" to={message.runUrl}>
              Xem lượt hỏi <ChevronRight size={15} aria-hidden />
            </Link>
          )}
        </li>
      ))}
    </ol>
  );
}

export function HeritageQAHistory() {
  const app = useApp();
  const { conversationId } = useParams<{ conversationId: string }>();
  const [response, setResponse] = useState<HistoryResponse>();
  const [attempt, setAttempt] = useState(0);
  const { product, restoringIdentity } = app;
  const apiMode = app.mode === "api";
  const canLoad =
    apiMode &&
    Boolean(app.apiSession) &&
    app.capabilities?.features?.conversations;
  const key = JSON.stringify([
    app.apiSession?.session_id,
    conversationId,
    attempt,
  ]);

  useEffect(() => {
    if (!canLoad || restoringIdentity) return;
    const controller = new AbortController();
    void loadHistory(product, conversationId, controller.signal)
      .then((view) => {
        if (!controller.signal.aborted) setResponse({ key, view });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        const missing =
          conversationId &&
          reason instanceof ApiError &&
          [404, 422].includes(reason.status);
        setResponse({ key, error: missing ? "missing" : "unavailable" });
      });
    return () => controller.abort();
  }, [canLoad, conversationId, key, product, restoringIdentity]);

  const current = response?.key === key ? response : undefined;
  const view = apiMode
    ? current && "view" in current
      ? current.view
      : undefined
    : previewHistory(conversationId);
  const missing = apiMode
    ? current && "error" in current && current.error === "missing"
    : !view;

  let content: ReactNode;
  if (apiMode && restoringIdentity) {
    content = <StatusCard kind="loading" title="Đang mở lịch sử…" />;
  } else if (apiMode && !app.apiSession) {
    content = (
      <EmptyState
        icon={<History size={26} />}
        title="Chưa có lịch sử trong phiên này"
        action={
          <Link className="button primary" to="/dang-nhap">
            Đăng nhập
          </Link>
        }
      >
        Đăng nhập để xem lại những cuộc trò chuyện đã lưu trong tài khoản.
      </EmptyState>
    );
  } else if (apiMode && !app.capabilities && app.capabilitiesError) {
    content = (
      <StatusCard kind="error" title="Chưa tải được lịch sử hỏi đáp">
        <Button tone="secondary" onClick={() => void app.refreshCapabilities()}>
          Thử lại
        </Button>
      </StatusCard>
    );
  } else if (apiMode && app.capabilities && !canLoad) {
    content = (
      <StatusCard kind="info" title="Lịch sử hội thoại chưa khả dụng" />
    );
  } else if (missing) {
    content = (
      <StatusCard kind="warning" title="Không tìm thấy cuộc trò chuyện" />
    );
  } else if (current && "error" in current && apiMode) {
    content = (
      <StatusCard kind="error" title="Chưa tải được lịch sử hỏi đáp">
        <Button
          tone="secondary"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Thử lại
        </Button>
      </StatusCard>
    );
  } else if (view) {
    content = <HistoryContent view={view} />;
  } else {
    content = <StatusCard kind="loading" title="Đang tải lịch sử…" />;
  }

  return (
    <div className="public-content site-qa site-qa-history">
      <header className="site-qa-heading">
        <h1>
          {view?.kind === "conversation"
            ? view.title
            : conversationId
              ? "Cuộc trò chuyện"
              : "Lịch sử hỏi đáp"}
        </h1>
        <Link
          className="button secondary"
          to={conversationId ? historyPath : "/hoi-dap"}
        >
          <ArrowLeft size={17} aria-hidden />{" "}
          {conversationId ? "Về lịch sử" : "Về Hỏi đáp"}
        </Link>
      </header>
      {content}
    </div>
  );
}
