import type { PreviewHeritage } from "../../preview/types";
import { normalizeSearch } from "../heritage/heritageRegions";

export const questionTopics = [
  ["Giới thiệu di tích", "Di tích trong ảnh có tên là gì?"],
  [
    "Lịch sử xây dựng",
    "Hãy giới thiệu lịch sử xây dựng của di tích trong ảnh.",
  ],
  [
    "Đặc điểm kiến trúc",
    "Công trình trong ảnh có đặc điểm kiến trúc nào nổi bật?",
  ],
  ["Ý nghĩa văn hóa", "Di tích này có ý nghĩa văn hóa gì với địa phương?"],
] as const;

export const publicSuggestions = questionTopics.map(([, question]) => question);

export function heritageAnswerUrl(runId: string, conversationId = "") {
  const params = new URLSearchParams({ luot: runId });
  if (conversationId) params.set("conversation", conversationId);
  return `/hoi-dap?${params}`;
}

export function answerFromPreview(
  question: string,
  heritage?: PreviewHeritage,
) {
  if (!heritage)
    return "Ảnh này chưa liên kết với hồ sơ minh họa. Hãy thử ảnh mẫu hoặc chuyển sang kết nối API để phân tích ảnh.";
  const topic = normalizeSearch(question);
  if (/o dau|dia chi|vi tri/.test(topic))
    return heritage.address || heritage.province;
  if (/van hoa|tin nguong|y nghia/.test(topic) && heritage.culturalValue)
    return heritage.culturalValue;
  if (/lich su|khi nao|xay dung|nien dai/.test(topic) && heritage.history)
    return heritage.history;
  return heritage.introduction;
}
