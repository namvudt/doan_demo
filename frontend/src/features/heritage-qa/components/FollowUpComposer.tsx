import { Link } from "react-router-dom";
import { Button } from "../../../components/Button";
import { Field } from "../../../ui/Ui";
import type { useHeritageChat } from "../hooks/useHeritageChat";
import { heritageAnswerUrl } from "../publicQuestions";

export function FollowUpComposer({
  chat,
  loading,
  publicSite = false,
}: {
  chat: ReturnType<typeof useHeritageChat>;
  loading: boolean;
  publicSite?: boolean;
}) {
  const {
    conversations,
    conversationMessages,
    conversationTitle,
    setConversationTitle,
    memoryEnabled,
    setMemoryEnabled,
    conversationBusy,
    conversationError,
    conversationSupported,
    selectedConversation,
    chooseConversation,
    createConversation,
    clearMemory,
  } = chat;
  if (!conversationSupported) return null;
  return (
    <details
      className="chat-readiness-details"
      open={publicSite && selectedConversation ? true : undefined}
    >
      <summary>Hội thoại và ngữ cảnh (tùy chọn)</summary>
      <Field label="Hội thoại đang dùng">
        <select
          value={selectedConversation}
          disabled={loading || conversationBusy}
          onChange={(event) => chooseConversation(event.target.value)}
        >
          <option value="">
            {publicSite ? "Tạo hội thoại khi gửi" : "Câu hỏi độc lập"}
          </option>
          {conversations.map((chat) => (
            <option
              key={chat.conversation_id}
              value={chat.conversation_id}
              disabled={chat.archived}
            >
              {chat.title}
              {chat.memory_enabled ? " · có ngữ cảnh" : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Tên hội thoại mới">
        <input
          value={conversationTitle}
          maxLength={160}
          onChange={(event) => setConversationTitle(event.target.value)}
          disabled={conversationBusy}
          placeholder="Đặt tên để dễ tìm lại"
        />
      </Field>
      <label className="checkbox-row conversation-memory-option">
        <input
          type="checkbox"
          checked={memoryEnabled}
          onChange={(event) => setMemoryEnabled(event.target.checked)}
          disabled={conversationBusy}
        />{" "}
        Cho hội thoại mới dùng ngữ cảnh có giới hạn
      </label>
      <p className="small muted">
        Ngữ cảnh tối đa 8 tin nhắn và 4.000 ký tự; lời người dùng và đáp án
        trước vẫn cần kiểm chứng.
      </p>
      <Button
        type="button"
        tone="secondary"
        disabled={loading || conversationBusy}
        onClick={() => void createConversation()}
      >
        Tạo hội thoại
      </Button>
      {selectedConversation && (
        <>
          <Button type="button" tone="ghost" onClick={clearMemory}>
            Quên ngữ cảnh cũ
          </Button>
          <details>
            <summary>Lịch sử hội thoại ({conversationMessages.length})</summary>
            {conversationMessages.map((message) => (
              <article key={message.message_id}>
                <strong>{message.role === "user" ? "Bạn" : "Trợ lý"}</strong>
                <p>{message.content.slice(0, 700)}</p>
                <Link
                  to={
                    publicSite
                      ? heritageAnswerUrl(message.run_id, selectedConversation)
                      : `/chat/runs/${message.run_id}`
                  }
                >
                  Xem lượt xử lý
                </Link>
              </article>
            ))}
          </details>
        </>
      )}
      {conversationError && (
        <p className="form-alert" role="alert">
          {conversationError}
        </p>
      )}
    </details>
  );
}
