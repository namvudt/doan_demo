import { useCallback, useState } from "react";
import { ApiError, isExecutionSettled } from "../../../api/contracts";
import type { ResultView } from "../../../api/schema";
import { useApp } from "../../../app/AppContext";
import type { ApiRunState } from "../types/heritageQA.types";
import { useWorkflowEvents } from "./useWorkflowEvents";

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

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
      const settled = isExecutionSettled(run.execution_status);
      const eventQuery = { limit: 500, include_draft: !settled };
      const [history, sources, steps, metrics, feedback, workflow] =
        await Promise.all([
          api.eventHistory(runId, { ...eventQuery, after: 0 }),
          api.sources(runId),
          api.steps(runId),
          api.metrics(runId),
          api.feedback(runId),
          api.workflow().catch(() => undefined),
        ]);
      const events = [...history.items];
      let cursor = history.next_after;
      while (cursor < run.event_count) {
        const page = await api.eventHistory(runId, { ...eventQuery, after: cursor });
        if (page.next_after <= cursor) break;
        events.push(...page.items);
        cursor = page.next_after;
      }
      let result: ResultView | undefined;
      if (settled) {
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
      setState((current) => ({
        run,
        events: current.run?.run_id === runId && !settled
          ? [...events, ...current.events.filter((event) => event.sequence > cursor)]
          : events,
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
      }));
      return { run, cursor };
    } catch (reason) {
      setState((current) => ({
        ...current,
        loading: false,
        error: reason instanceof Error ? reason.message : "Không tải được run.",
      }));
    }
  }, [api, apiSession, runId]);
  useWorkflowEvents(api, runId, refresh, setState);

  const active = state.run && !isExecutionSettled(state.run.execution_status);
  if (!active) return { state, refresh, draft: "" };

  const stages = { ...state.steps?.items };
  let draft = "";
  for (const event of state.events) {
    const { node, payload } = event.data;
    if (event.event === "draft.delta") {
      const content = fields(payload).content;
      if (typeof content === "string") draft += content;
    }
    if (event.event === "draft.reset" || (node === "aggregate" &&
      ["stage.running", "stage.failed"].includes(event.event))) {
      draft = "";
    }
    if (event.event.startsWith("stage.") && typeof node === "string") {
      const previous = stages[node];
      if (typeof previous?.sequence === "number" && previous.sequence >= event.sequence) continue;
      const update = fields(payload);
      const details = { ...fields(previous?.payload), ...update };
      if (node === "aggregate") delete details.content;
      stages[node] = { ...event.data, payload: details };
    }
  }
  return { state: { ...state, steps: { run_id: runId, items: stages } }, refresh, draft };
}
