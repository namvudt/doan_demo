import { ShieldAlert } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";

export function ForbiddenPage() {
  const location = useLocation();
  const reason = (location.state as { reason?: string } | null)?.reason;
  return (
    <div className="page-shell centered-page">
      <EmptyState
        title="Bạn không có quyền mở trang này"
        icon={<ShieldAlert size={31} />}
      >
        {reason || "Route này cần một vai trò phù hợp."}
        <br />
        <Link to="/heritages">Trở về thư viện</Link>
      </EmptyState>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="page-shell centered-page">
      <EmptyState
        title="Không tìm thấy trang"
        icon={<span className="error-code">404</span>}
      >
        Địa chỉ có thể đã thay đổi.{" "}
        <Link to="/heritages">Trở về thư viện di sản</Link>.
      </EmptyState>
    </div>
  );
}

export function RouteErrorPage() {
  return (
    <div className="page-shell centered-page">
      <ErrorState title="Không thể hiển thị trang">
        <p>
          Đã xảy ra lỗi giao diện ngoài dự kiến. Dữ liệu API không được thay thế
          bằng fixture.
        </p>
        <Button onClick={() => window.location.reload()}>
          Tải lại ứng dụng
        </Button>
      </ErrorState>
    </div>
  );
}
