import { Heart } from "lucide-react";
import { useState } from "react";
import { useApp } from "../../../app/AppContext";
import { Button } from "../../../components/Button";

export function SaveAnswerButton({
  runId,
  saved,
  onChange,
}: {
  runId: string;
  saved: boolean;
  onChange?: () => Promise<unknown>;
}) {
  const app = useApp();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      await app.api.bookmarkRun(runId, !saved);
      await Promise.all([app.refreshSavedRuns(), onChange?.()]);
    } catch (error) {
      app.notify(
        error instanceof Error
          ? error.message
          : "Không cập nhật được mục đã lưu.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      tone="secondary"
      aria-pressed={saved}
      disabled={busy}
      onClick={() => void toggle()}
    >
      <Heart size={17} fill={saved ? "currentColor" : "none"} />
      {saved ? "Bỏ lưu câu hỏi" : "Lưu câu hỏi"}
    </Button>
  );
}
