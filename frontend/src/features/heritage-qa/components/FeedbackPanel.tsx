import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "../../../components/Button";
import type { HeritageQARating } from "../types/heritageQA.types";

export function FeedbackPanel({
  onRate,
  form,
}: {
  onRate: (rating: HeritageQARating) => void;
  form?: {
    note: string;
    setNote: (note: string) => void;
    busy: boolean;
    rating?: string | null;
  };
}) {
  return (
    <section className={form ? "feedback-card feedback-form" : "feedback-card"}>
      <div>
        <strong>
          {form
            ? "Đánh giá câu trả lời"
            : "Kết quả mô phỏng này có rõ ràng không?"}
        </strong>
        <p>
          {form
            ? "Đánh dấu thông tin hữu ích hoặc cần kiểm tra lại."
            : "Phản hồi được lưu trong bản Preview của phiên này."}
        </p>
      </div>
      {form && (
        <textarea
          aria-label="Ghi chú phản hồi"
          maxLength={1500}
          value={form.note}
          onChange={(event) => form.setNote(event.target.value)}
          placeholder="Ghi chú tùy chọn…"
        />
      )}
      <div>
        <Button
          tone="secondary"
          disabled={form?.busy}
          aria-pressed={form ? form.rating === "helpful" : undefined}
          onClick={() => onRate("helpful")}
        >
          <ThumbsUp size={16} /> Hữu ích
        </Button>
        <Button
          tone="secondary"
          disabled={form?.busy}
          aria-pressed={form ? form.rating === "needs_review" : undefined}
          onClick={() => onRate("needs_review")}
        >
          <ThumbsDown size={16} /> Cần xem lại
        </Button>
      </div>
    </section>
  );
}
