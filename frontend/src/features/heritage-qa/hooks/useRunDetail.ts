import { useCallback, useState } from "react";
import { ApiError, isExecutionSettled } from "../../../api/contracts";
import type { ResultView } from "../../../api/schema";
import { useApp } from "../../../app/AppContext";
import type { ApiRunState } from "../types/heritageQA.types";
import { useWorkflowEvents } from "./useWorkflowEvents";

export function useRunDetail(runId: string) {
  const { api, apiSession } = useApp();
  const [state, setState] = useState<ApiRunState>({
    events: [],
    sources: [],
    loading: true,
  });
  const refresh = useCallback(async () => {
    if (!apiSession) return;
    try {
      const run = await api.run(runId);
      const [history, sources, steps, metrics, feedback, workflow] =
        await Promise.all([
          api.eventHistory(runId, { after: 0, limit: 500 }),
          api.sources(runId),
          api.steps(runId),
          api.metrics(runId),
          api.feedback(runId),
          api.workflow().catch(() => undefined),
        ]);
      let result: ResultView | undefined;
      if (isExecutionSettled(run.execution_status)) {
        try {
          result = await api.result(runId);
        } catch (reason) {
          if (!(
            reason instanceof ApiError &&
            ["result_unavailable", "run_not_finished"].includes(reason.code)
          ))
            throw reason;
        }
      }
      setState({
        run,
        events: history.items,
        result,
        sources: sources.items,
        steps,
        metrics,
        feedback,
        workflow,
        loading: false,
        error: workflow
          ? undefined
          : "Tên giai đoạn đang tạm gián đoạn. Kết quả và các bước xử lý vẫn hiển thị bằng mã giai đoạn.",
      });
      return { run, cursor: history.next_after };
    } catch (reason) {
      setState((current) => ({
        ...current,
        loading: false,
        error: reason instanceof Error ? reason.message : "Không tải được run.",
      }));
    }
  }, [api, apiSession, runId]);
  useWorkflowEvents(api, runId, refresh, setState);
  return { state, refresh };
}
