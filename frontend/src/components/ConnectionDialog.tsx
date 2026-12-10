import { ShieldCheck, Sparkles, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../app/AppContext";
import { BackendConnection } from "../ui/BackendConnection";
import { Button } from "./Button";

export function ConnectionDialog({
  onClose,
  loginPath = "/login",
}: {
  onClose: () => void;
  loginPath?: string;
}) {
  const app = useApp();
  const navigate = useNavigate();

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="dialog-card settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mode-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="dialog-head">
          <div>
            <h2 id="mode-title">Cài đặt kết nối</h2>
          </div>
          <button className="icon-button" aria-label="Đóng" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        <div className="mode-options">
          <button
            className={app.mode === "preview" ? "selected" : ""}
            onClick={() => app.switchMode("preview")}
          >
            <Sparkles size={21} />
            <span>
              <strong>Chế độ minh họa</strong>
            </span>
          </button>
          <button
            className={app.mode === "api" ? "selected" : ""}
            onClick={() => app.switchMode("api")}
          >
            <ShieldCheck size={21} />
            <span>
              <strong>Chế độ trực tuyến</strong>
            </span>
          </button>
        </div>
        <BackendConnection />
        <div className="dialog-actions">
          <Button tone="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button
            onClick={() => {
              onClose();
              navigate(loginPath);
            }}
          >
            Tiếp tục
          </Button>
        </div>
      </section>
    </div>
  );
}
