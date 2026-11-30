import type { ReactNode } from "react";
import { CheckCircle2, ChevronDown, CircleStop, Workflow } from "lucide-react";
import { Badge } from "../../../ui/Ui";
import type { ApiRunState, PreviewRun } from "../types/heritageQA.types";

function WorkflowProgress({
  hint,
  children,
}: {
  hint: string;
  children: ReactNode;
}) {
  return (
    <details className="execution-details">
      <summary>
        <span>
          <Workflow size={18} /> Chi tiết xử lý
        </span>
        <span className="execution-summary-hint">{hint}</span>
        <ChevronDown size={17} />
      </summary>
      <aside className="execution-column">{children}</aside>
    </details>
  );
}

export function PreviewWorkflowProgress({
  stages,
}: {
  stages: PreviewRun["stages"];
}) {
  return (
    <WorkflowProgress hint="Các bước và trạng thái">
      <section className="panel">
        <div className="section-head">
          <div>
            <span className="eyebrow">THỰC THI</span>
            <h2>Workflow stages</h2>
          </div>
        </div>
        <div className="stage-list">
          {stages.map((stage) => (
            <div key={stage.id} className={stage.status}>
              <span>
                {stage.status === "completed" ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <CircleStop size={16} />
                )}
              </span>
              <div>
                <strong>{stage.title}</strong>
                <p>{stage.summary}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="panel limitation-panel">
        <h3>Model calls / attempts</h3>
        <p>Dữ liệu Preview không gọi model.</p>
        <h3>Tool / API calls</h3>
        <p>Không có trace tool; frontend không dựng lại dữ liệu giả.</p>
      </section>
    </WorkflowProgress>
  );
}

export function RunWorkflowProgress({
  state,
}: {
  state: Pick<ApiRunState, "steps" | "metrics" | "workflow" | "result">;
}) {
  const stages = Object.entries(state.steps?.items || {});
  const calls = state.metrics?.calls || [];
  const stageTitles = new Map(
    state.workflow?.stages.map((stage) => [stage.id, stage.title]),
  );
  return (
    <WorkflowProgress hint="Các bước và trạng thái">
      <section className="panel execution-panel">
        <div className="section-head">
          <div>
            <span className="eyebrow">MỨC 1</span>
            <h2>Workflow stages</h2>
          </div>
          <Workflow size={20} />
        </div>
        {stages.length ? (
          <div className="stage-list">
            {stages.map(([id, raw]) => {
              const stage = raw as Record<string, unknown>;
              const payload = (stage.payload || {}) as Record<string, unknown>;
              return (
                <details key={id}>
                  <summary>
                    <span
                      className={`status-dot ${String(stage.status || "waiting")}`}
                    />
                    <span>
                      <strong>{stageTitles.get(id) || id}</strong>
                      <small>{String(stage.status || "waiting")}</small>
                    </span>
                    <ChevronDown size={15} />
                  </summary>
                  <p>
                    {String(payload.summary || "Không có tóm tắt công khai.")}
                  </p>
                  <pre>{JSON.stringify(stage, null, 2)}</pre>
                </details>
              );
            })}
          </div>
        ) : (
          <p className="muted">Chưa có snapshot giai đoạn.</p>
        )}
      </section>
      <section className="panel execution-panel">
        <div className="section-head">
          <div>
            <span className="eyebrow">MỨC 2</span>
            <h2>Model attempts</h2>
          </div>
          <Badge>{calls.length}</Badge>
        </div>
        {calls.length ? (
          <div className="call-list">
            {calls.map((raw, index) => {
              const call = raw as Record<string, unknown>;
              return (
                <details
                  key={`${String(call.agent_role || "call")}-${String(call.attempt || index)}`}
                >
                  <summary>
                    <span>
                      <strong>{String(call.agent_role || "Model call")}</strong>
                      <small>
                        {String(call.status || "unknown")} ·{" "}
                        {String(
                          call.actual_provider || "provider không công khai",
                        )}
                      </small>
                    </span>
                    <ChevronDown size={15} />
                  </summary>
                  <pre>{JSON.stringify(call, null, 2)}</pre>
                </details>
              );
            })}
          </div>
        ) : (
          <p className="muted">API chưa ghi nhận model attempt công khai.</p>
        )}
      </section>
      <section className="panel limitation-panel">
        <span className="eyebrow">MỨC 3</span>
        <h3>Tool / API calls</h3>
        <p>
          {state.result?.tool_calls?.length
            ? `${state.result.tool_calls.length} lần dùng công cụ được backend ghi nhận; xem phần Nhận diện và bằng chứng.`
            : "Chưa có lần dùng công cụ được backend ghi nhận cho lượt này."}{" "}
          Frontend không tái dựng prompt hay hidden reasoning.
        </p>
      </section>
    </WorkflowProgress>
  );
}
