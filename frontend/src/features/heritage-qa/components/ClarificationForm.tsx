import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../../../app/AppContext";
import {
  createIdempotencyKey,
  evaluateRunModelMode,
} from "../../../api/contracts";
import type { ClarificationView, ResultView } from "../../../api/schema";
import { Button } from "../../../components/Button";
import { Field, StatusCard } from "../../../ui/Ui";

export function ClarificationForm({
  runId,
  result,
  resultUrl = (id) => `/chat/runs/${id}`,
}: {
  runId: string;
  result: ResultView;
  resultUrl?: (id: string) => string;
}) {
  const app = useApp();
  const navigate = useNavigate();
  const [pending, setPending] = useState<ClarificationView>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [selected, setSelected] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const uploaded = useRef<{ file: File; assetId: string } | undefined>(
    undefined,
  );
  const keys = useRef(new Map<string, string>());
  const gate = evaluateRunModelMode(app.capabilities, {
    allowLiveModelCalls: app.allowLiveModelCalls,
    liveModelConsent: app.liveModelConsent,
  });
  useEffect(() => {
    const controller = new AbortController();
    void app.api
      .clarification(runId, controller.signal)
      .then((view) => {
        if (!controller.signal.aborted) setPending(view);
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Không tải được yêu cầu bổ sung.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [app.api, runId]);
  const clarification = pending?.clarification;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!clarification || !gate.allowed || busy) return;
    setBusy(true);
    setError("");
    try {
      // Re-check mode before an optional upload and before creating the child run.
      await app.api.ensureRunMode();
      let assetId: string | undefined;
      if (file) {
        if (uploaded.current?.file !== file)
          uploaded.current = {
            file,
            assetId: (await app.api.uploadAsset(file)).asset_id,
          };
        assetId = uploaded.current.assetId;
      }
      const body = {
        clarification_id: clarification.clarification_id,
        revision: clarification.revision,
        answer: answer.trim(),
        ...(selected ? { selected_candidate: selected } : {}),
        ...(assetId ? { asset_id: assetId } : {}),
      };
      const identity = JSON.stringify(body);
      const key =
        keys.current.get(identity) || createIdempotencyKey("clarification");
      keys.current.set(identity, key);
      const child = await app.api.submitClarification(runId, body, key);
      navigate(resultUrl(child.run_id));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không gửi được thông tin bổ sung.",
      );
      // A concurrent continuation may already exist; read it without submitting again.
      void app.api
        .clarification(runId)
        .then(setPending)
        .catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="clarification-panel panel"
      aria-label="Bổ sung thông tin"
      data-testid="clarification-panel"
    >
      <span className="eyebrow">CẦN BẠN BỔ SUNG</span>
      <h2>Bổ sung thông tin</h2>
      {loading ? (
        <StatusCard kind="loading" title="Đang tải câu hỏi bổ sung…" />
      ) : pending?.continuation_run_id ? (
        <p>
          Thông tin đã được gửi.{" "}
          <Link to={resultUrl(pending.continuation_run_id)}>
            Mở lượt trả lời tiếp theo
          </Link>
          .
        </p>
      ) : clarification ? (
        <form onSubmit={submit}>
          <p>{clarification.question}</p>
          {clarification.options.length > 0 && (
            <Field label="Địa điểm bạn muốn đối chiếu">
              <select
                aria-label="Địa điểm bạn muốn đối chiếu"
                value={selected}
                disabled={busy}
                onChange={(event) => setSelected(event.target.value)}
              >
                <option value="">Chưa chọn / chưa chắc chắn</option>
                {clarification.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Thông tin bổ sung">
            <textarea
              aria-label="Thông tin bổ sung"
              value={answer}
              maxLength={2000}
              disabled={busy}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder="Chỉ bổ sung điều bạn biết; có thể để trống khi chọn ứng viên hoặc gửi ảnh."
            />
          </Field>
          <Field label="Ảnh bổ sung (tùy chọn)">
            <input
              aria-label="Ảnh bổ sung (tùy chọn)"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => {
                setFile(event.target.files?.[0] || null);
                uploaded.current = undefined;
              }}
            />
          </Field>
          <small>
            Câu hỏi gốc được giữ nguyên. Thông tin bạn cung cấp được dùng làm
            gợi ý để đối chiếu.
          </small>
          {!gate.allowed && <p className="form-alert">{gate.message}</p>}
          <Button
            type="submit"
            disabled={
              busy || !gate.allowed || (!answer.trim() && !selected && !file)
            }
          >
            {busy ? "Đang gửi bổ sung…" : "Gửi thông tin bổ sung"}
          </Button>
        </form>
      ) : (
        <p>
          {result.answer_status === "needs_clarification"
            ? "Yêu cầu bổ sung không còn khả dụng. Hãy làm mới để xem trạng thái mới nhất."
            : "Không có câu hỏi bổ sung đang chờ."}
        </p>
      )}
      {error && (
        <p className="form-alert" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
