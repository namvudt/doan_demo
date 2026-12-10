import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, Server, WifiOff } from "lucide-react";
import { useApp } from "../app/AppContext";
import "./backend-connection.css";

type Connection = {
  state: "checking" | "ready" | "limited" | "offline";
  mode?: string;
  checkedAt?: Date;
};

export function BackendConnection() {
  const { api } = useApp();
  const [connection, setConnection] = useState<Connection>({
    state: "checking",
  });
  const activeCheck = useRef<AbortController | null>(null);
  const check = useCallback(async () => {
    activeCheck.current?.abort();
    const controller = new AbortController();
    activeCheck.current = controller;
    setConnection({ state: "checking" });
    try {
      const [capabilities, health] = await Promise.all([
        api.capabilities(controller.signal),
        api.ready(controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setConnection({
        state:
          health.database &&
          health.worker &&
          (capabilities.model_mode === "demo" ||
            (capabilities.model_configured &&
              capabilities.missing_roles.length === 0))
            ? "ready"
            : "limited",
        mode: capabilities.model_mode,
        checkedAt: new Date(),
      });
    } catch {
      if (!controller.signal.aborted) {
        setConnection({ state: "offline", checkedAt: new Date() });
      }
    }
  }, [api]);

  useEffect(() => {
    void check();
    return () => activeCheck.current?.abort();
  }, [check]);

  const checking = connection.state === "checking";
  const ready = connection.state === "ready";
  const Icon = checking ? LoaderCircle : ready ? Server : WifiOff;
  return (
    <section
      className={`backend-connect ${connection.state}`}
      aria-label="Trạng thái kết nối"
    >
      <div className="backend-connect-heading">
        <span className="backend-connect-icon">
          <Icon size={21} className={checking ? "spin" : ""} />
        </span>
        <div role="status" aria-live="polite">
          <strong>
            {checking
              ? "Đang kiểm tra kết nối…"
              : ready
                ? "Dịch vụ đã sẵn sàng"
                : connection.state === "limited"
                  ? "Dịch vụ chưa sẵn sàng"
                  : "Chưa kết nối được dịch vụ"}
          </strong>
          {ready && connection.mode === "demo" && (
            <p>Kết quả hỏi đáp đang dùng dữ liệu mô phỏng.</p>
          )}
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Kiểm tra lại kết nối"
          onClick={check}
          disabled={checking}
        >
          <RefreshCw size={17} className={checking ? "spin" : ""} />
        </button>
      </div>
      {connection.checkedAt && (
        <div className="backend-connect-foot">
          <time dateTime={connection.checkedAt.toISOString()}>
            {connection.checkedAt.toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
        </div>
      )}
    </section>
  );
}
