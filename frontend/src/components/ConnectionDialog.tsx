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
            <span className="eyebrow">MÔI TRƯỜNG FRONTEND</span>
            <h2 id="mode-title">Chọn nguồn dữ liệu</h2>
          </div>
          <button className="icon-button" aria-label="Đóng" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        <p>
          Hai chế độ được cách ly. Lỗi API không bao giờ tự chuyển sang dữ liệu
          mô phỏng.
        </p>
        <div className="mode-options">
          <button
            className={app.mode === "preview" ? "selected" : ""}
            onClick={() => app.switchMode("preview")}
          >
            <Sparkles size={21} />
            <span>
              <strong>UI Preview</strong>
              <small>Luồng tài khoản, catalog, bản đồ và admin mô phỏng.</small>
            </span>
          </button>
          <button
            className={app.mode === "api" ? "selected" : ""}
            onClick={() => app.switchMode("api")}
          >
            <ShieldCheck size={21} />
            <span>
              <strong>API Integration</strong>
              <small>
                Phiên khách và VQA theo backend thật; không fallback.
              </small>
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
