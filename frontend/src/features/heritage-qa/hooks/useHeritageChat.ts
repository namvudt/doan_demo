import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Conversation, ConversationMessage } from "../../../api/product";
import { useApp } from "../../../app/AppContext";

export function useHeritageChat() {
  const app = useApp();
  const [params, setParams] = useSearchParams();
  const selectedConversation = params.get("conversation") || "";
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationMessages, setConversationMessages] = useState<
    ConversationMessage[]
  >([]);
  const [conversationTitle, setConversationTitle] = useState("");
  const [memoryEnabled, setMemoryEnabled] = useState(false);
  const [conversationBusy, setConversationBusy] = useState(false);
  const [conversationError, setConversationError] = useState("");
  const conversationSupported =
    app.capabilities?.features?.conversations === true;
  useEffect(() => {
    if (!app.apiSession || !conversationSupported) {
      setConversations([]);
      return;
    }
    const controller = new AbortController();
    void app.product
      .conversations(controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setConversations(page.items);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setConversationError(
            reason instanceof Error
              ? reason.message
              : "Không tải được hội thoại.",
          );
      });
    return () => controller.abort();
  }, [app.product, app.apiSession, conversationSupported]);
  useEffect(() => {
    setConversationMessages([]);
    if (!app.apiSession || !conversationSupported || !selectedConversation)
      return;
    const controller = new AbortController();
    setConversationError("");
    void app.product
      .messages(selectedConversation, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setConversationMessages(page.items);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setConversationError(
            reason instanceof Error
              ? reason.message
              : "Không tải được tin nhắn.",
          );
      });
    return () => controller.abort();
  }, [
    app.product,
    app.apiSession,
    conversationSupported,
    selectedConversation,
  ]);
  const chooseConversation = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set("conversation", id);
    else next.delete("conversation");
    setParams(next, { replace: true });
  };
  const createConversation = async () => {
    setConversationBusy(true);
    setConversationError("");
    try {
      const created = await app.product.createConversation(
        conversationTitle.trim() || "Hội thoại mới",
        memoryEnabled,
      );
      setConversations((current) => [created, ...current]);
      chooseConversation(created.conversation_id);
      setConversationTitle("");
      app.notify("Đã tạo hội thoại. Chưa gửi câu hỏi tới model.");
    } catch (reason) {
      setConversationError(
        reason instanceof Error ? reason.message : "Không tạo được hội thoại.",
      );
    } finally {
      setConversationBusy(false);
    }
  };

  const clearMemory = () =>
    void app.product
      .clearMemory(selectedConversation)
      .then(() => app.notify("Các lượt tiếp theo không dùng ngữ cảnh cũ."))
      .catch((reason: unknown) =>
        setConversationError(
          reason instanceof Error ? reason.message : "Không xóa được ngữ cảnh.",
        ),
      );

  return {
    selectedConversation,
    conversations,
    conversationMessages,
    conversationTitle,
    setConversationTitle,
    memoryEnabled,
    setMemoryEnabled,
    conversationBusy,
    conversationError,
    conversationSupported,
    chooseConversation,
    createConversation,
    clearMemory,
  };
}
