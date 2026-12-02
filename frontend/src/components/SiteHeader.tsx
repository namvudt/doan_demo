import { Menu, Search, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../app/AppContext";
import { usePreview } from "../preview/PreviewProvider";

const navigation = [
  ["/", "Trang chủ"],
  ["/gioi-thieu", "Giới thiệu"],
  ["/di-san/di-tich", "Di sản"],
  ["/hoi-dap", "Hỏi đáp"],
  ["/tro-choi", "Trò chơi"],
] as const;

export function SiteWordmark() {
  return (
    <img
      className="site-wordmark"
      src="/am-sac-viet/logo.png"
      alt="Âm Sắc Việt"
      width="106"
      height="94"
    />
  );
}

export function SiteHeader({
  onOpenSettings,
  legacy = false,
}: {
  onOpenSettings: () => void;
  legacy?: boolean;
}) {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const location = useLocation();
  const [openAt, setOpenAt] = useState("");
  const toggle = useRef<HTMLButtonElement>(null);
  const firstLink = useRef<HTMLAnchorElement>(null);
  const open = openAt === location.key;
  const identity =
    app.mode === "preview" ? preview.currentUser : app.apiSession;
  const admin = app.mode === "preview" && preview.currentRole === "admin";
  const close = () => {
    setOpenAt("");
    toggle.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    firstLink.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenAt("");
        toggle.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const query = String(new FormData(form).get("site-search") ?? "").trim();
    setOpenAt("");
    navigate({
      pathname: "/di-san/di-tich",
      search: query ? new URLSearchParams({ q: query }).toString() : "",
    });
    form.reset();
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link
          to="/"
          aria-label="Âm Sắc Việt · Trang chủ"
          onClick={() => setOpenAt("")}
        >
          <SiteWordmark />
        </Link>
        <nav className="main-nav site-nav" aria-label="Điều hướng trang web">
          {navigation.map(([to, label]) => (
            <NavLink
              to={legacy && label === "Di sản" ? "/heritages" : to}
              key={to}
              end={to === "/"}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="site-header-actions">
          <form
            className="site-search"
            onSubmit={search}
            role="search"
            aria-label="Tìm trên Âm Sắc Việt"
          >
            <input
              name="site-search"
              aria-label="Tìm trên website"
              placeholder="Tìm kiếm"
              maxLength={200}
            />
            <button type="submit" aria-label="Tìm kiếm">
              <Search size={20} />
            </button>
          </form>
          <div className="site-account-menu">
            <button
              ref={toggle}
              className="site-account"
              type="button"
              aria-label={open ? "Đóng điều hướng" : "Mở điều hướng"}
              aria-controls={open ? "site-menu" : undefined}
              aria-expanded={open}
              onClick={() => (open ? close() : setOpenAt(location.key))}
            >
              {open ? (
                <X size={24} />
              ) : (
                <>
                  <UserRound className="site-account-icon" size={32} />
                  <Menu className="site-menu-icon" size={24} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
      {legacy && (
        <div className="site-tools">
          <nav className="main-nav site-tool-links" aria-label="Công cụ di sản">
            <NavLink to="/map">Bản đồ</NavLink>
            <NavLink to="/favorites">Mục đã lưu</NavLink>
            {admin && (
              <NavLink to="/admin/heritages">Quản trị nội dung</NavLink>
            )}
          </nav>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Mở trạng thái kết nối"
          >
            {app.mode === "preview" ? "Preview" : "Kết nối API"}
          </button>
        </div>
      )}
      {open && (
        <div className="site-drawer-layer">
          <button
            className="site-drawer-backdrop"
            type="button"
            aria-label="Đóng menu"
            onClick={close}
          />
          <nav
            id="site-menu"
            className="site-drawer"
            aria-label="Điều hướng chính"
          >
            <div className="site-drawer-links">
              {navigation.map(([to, label], index) => (
                <NavLink
                  ref={index === 0 ? firstLink : undefined}
                  to={to}
                  key={to}
                  end={to === "/"}
                  onClick={() => setOpenAt("")}
                >
                  {label}
                </NavLink>
              ))}
              <NavLink to="/map" onClick={() => setOpenAt("")}>
                Bản đồ
              </NavLink>
              <NavLink to="/bo-suu-tap" onClick={() => setOpenAt("")}>
                Bộ sưu tập
              </NavLink>
              {admin && (
                <NavLink to="/admin/heritages" onClick={() => setOpenAt("")}>
                  Quản trị nội dung
                </NavLink>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpenAt("");
                  onOpenSettings();
                }}
              >
                {app.mode === "preview"
                  ? "Nguồn dữ liệu · Preview"
                  : "Nguồn dữ liệu · API"}
              </button>
            </div>
            <div className="site-drawer-account">
              <Link
                to={identity ? "/profile" : "/dang-nhap"}
                onClick={() => setOpenAt("")}
              >
                {identity ? "Hồ sơ của bạn" : "Đăng nhập"}
              </Link>
              {!identity && (
                <Link to="/dang-ky" onClick={() => setOpenAt("")}>
                  Đăng ký
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
