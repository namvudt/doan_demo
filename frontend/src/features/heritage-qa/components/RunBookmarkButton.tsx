import { BookHeart } from "lucide-react";
import { useState } from "react";
import { useApp } from "../../../app/AppContext";
import { Button } from "../../../components/Button";

export function RunBookmarkButton({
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
      await app.setRunBookmark(runId, !saved);
      await onChange?.();
    } catch (reason) {
      app.notify(
        reason instanceof Error
          ? reason.message
          : "Không cập nhật được mục đã lưu.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      tone="secondary"
      aria-pressed={saved}
      disabled={busy || app.savedRunsLoading}
      onClick={() => void toggle()}
    >
      <BookHeart size={17} aria-hidden="true" />
      {saved ? "Bỏ lưu" : "Lưu kết quả"}
    </Button>
  );
}
