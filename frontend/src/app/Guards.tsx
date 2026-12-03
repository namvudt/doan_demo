import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useApp } from "./AppContext";
import { usePreview } from "../preview/PreviewProvider";
import { StatusCard } from "../ui/Ui";

export function RequireIdentity() {
  const app = useApp();
  const preview = usePreview();
  const location = useLocation();
  const allowed =
    app.mode === "preview" ? preview.isAuthenticated : Boolean(app.apiSession);
  return allowed ? (
    <Outlet />
  ) : (
    <Navigate
      to="/dang-nhap"
      replace
      state={{ from: `${location.pathname}${location.search}` }}
    />
  );
}

export function RequireAdmin() {
  const app = useApp();
  const preview = usePreview();
  const location = useLocation();
  if (app.mode === "api") {
    if (!app.capabilities)
      return (
        <div className="page-shell">
          <StatusCard
            kind={app.capabilitiesError ? "error" : "loading"}
            title={
              app.capabilitiesError
                ? "Không kiểm tra được kết nối quản trị"
                : "Đang kiểm tra tính năng quản trị…"
            }
          >
            {app.capabilitiesError}
          </StatusCard>
        </div>
      );
    if (
      !app.capabilities.features?.accounts ||
      !app.capabilities.features?.content_editorial
    )
      return (
        <div className="page-shell">
          <StatusCard
            kind="warning"
            title="Backend chưa hỗ trợ quản trị nội dung"
          />
        </div>
      );
    if (!app.apiSession)
      return (
        <Navigate
          to="/dang-nhap"
          replace
          state={{ from: `${location.pathname}${location.search}` }}
        />
      );
    if (app.account?.role !== "admin")
      return (
        <Navigate
          to="/forbidden"
          replace
          state={{ reason: "Cần tài khoản có vai trò admin do backend cấp." }}
        />
      );
    return (
      <div className="page-shell">
        <StatusCard kind="info" title="Giao diện quản trị API chưa hỗ trợ">
          Backend xác nhận vai trò admin. Các thao tác biên tập hiện thực hiện
          qua API quản trị.
        </StatusCard>
      </div>
    );
  }
  if (!preview.isAuthenticated)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  if (preview.currentRole !== "admin")
    return (
      <Navigate
        to="/forbidden"
        replace
        state={{ reason: "Cần vai trò quản trị viên trong UI Preview." }}
      />
    );
  return <Outlet />;
}
