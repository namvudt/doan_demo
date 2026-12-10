import { useEffect, type Dispatch, type SetStateAction } from "react";
import { ApiError, isExecutionSettled } from "../../../api/contracts";
import type { RunView } from "../../../api/schema";
import type { useApp } from "../../../app/AppContext";
import type { ApiRunState } from "../types/heritageQA.types";

export function useWorkflowEvents(
  api: ReturnType<typeof useApp>["api"],
  runId: string,
  refresh: () => Promise<{ run: RunView; cursor: number } | undefined>,
  setState: Dispatch<SetStateAction<ApiRunState>>,
) {
  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    void (async () => {
      let snapshot = await refresh();
      if (!snapshot) return;
      let cursor = snapshot.cursor;
      while (!disposed && !isExecutionSettled(snapshot.run.execution_status)) {
        try {
          await api.streamRunEvents(runId, {
            signal: controller.signal,
            after: cursor,
            include_draft: true,
            onEvent: (event) => {
              if (event.sequence <= cursor) return;
              cursor = event.sequence;
              setState((current) => ({
                ...current,
                events: [
                  ...current.events.filter(
                    (item) => item.sequence !== event.sequence,
                  ),
                  event,
                ].sort((a, b) => a.sequence - b.sequence),
              }));
            },
          });
        } catch (reason) {
          if (controller.signal.aborted || disposed) return;
          if (reason instanceof ApiError && reason.code === "session_expired") {
            setState((current) => ({
              ...current,
              error:
                "Phiên đã hết hạn; stream đã dừng và không tạo phiên thay thế.",
            }));
            return;
          }
        }
        if (disposed) return;
        const next = await refresh();
        if (!next) return;
        snapshot = next;
        cursor = Math.max(cursor, next.cursor);
        if (!isExecutionSettled(snapshot.run.execution_status)) {
          await new Promise((resolve) => window.setTimeout(resolve, 800));
        }
      }
    })();
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [api, refresh, runId, setState]);
}
