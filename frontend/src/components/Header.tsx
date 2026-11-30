import { ChevronRight, Menu } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useApp } from "../app/AppContext";
import { usePreview } from "../preview/PreviewProvider";

const pageNames: Record<string, string> = {
  chat: "Hỏi đáp hình ảnh",
  heritages: "Thư viện di sản",
  map: "Bản đồ",
  favorites: "Mục đã lưu",
  profile: "Hồ sơ",
  admin: "Quản trị",
  forbidden: "Không có quyền",
};

export function Header({
  mobileOpen,
  onOpenNavigation,
  onOpenSettings,
}: {
  mobileOpen: boolean;
  onOpenNavigation: () => void;
  onOpenSettings: () => void;
}) {
  const app = useApp();
  const preview = usePreview();
  const { pathname } = useLocation();
  const segment = pathname.split("/").filter(Boolean)[0] || "heritages";
  const identity =
    app.mode === "preview" ? preview.currentUser : app.apiSession;

  return (
    <header className="app-topbar">
      <div className="topbar-path">
        <button
          className="icon-button mobile-only"
          aria-label="Mở điều hướng"
          aria-expanded={mobileOpen}
          aria-controls="primary-navigation"
          onClick={() => onOpenNavigation()}
        >
          <Menu size={21} />
        </button>
        <Link to="/heritages">Di Sản</Link>
        <ChevronRight size={14} />
        <strong>{pageNames[segment] || "Ứng dụng"}</strong>
      </div>
      <div className="topbar-actions">
        <button
          type="button"
          aria-label="Mở trạng thái kết nối"
          onClick={() => onOpenSettings()}
          className={`connection-pill ${app.mode === "api" && app.capabilities?.model_mode !== "demo" ? "warning" : ""}`}
        >
          <span />
          {app.mode === "preview"
            ? "Preview"
            : app.capabilities?.model_mode === "demo"
              ? "API demo"
              : app.capabilities?.model_mode === "live"
                ? "AI live"
                : "API chưa sẵn sàng"}
        </button>
        {identity ? (
          <Link className="topbar-profile-link" to="/profile">
            Hồ sơ
          </Link>
        ) : (
          <Link className="button secondary compact" to="/login">
            Truy cập
          </Link>
        )}
      </div>
    </header>
  );
}
