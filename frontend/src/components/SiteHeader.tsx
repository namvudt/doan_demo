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
  ["/map", "Bản đồ"],
  ["/bo-suu-tap", "Mục đã lưu"],
] as const;

export function SiteWordmark() {
  return (
    <img
      className="site-wordmark"
      src="/am-sac-viet/logo.png"
      alt="Âm Sắc Việt"
      width="78"
      height="78"
    />
  );
}

export function SiteHeader({ onOpenSettings }: { onOpenSettings: () => void }) {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const location = useLocation();
  const [openAt, setOpenAt] = useState("");
  const toggle = useRef<HTMLButtonElement>(null);
  const firstLink = useRef<HTMLAnchorElement>(null);
  const open = openAt === location.key;
  const identity = app.mode === "preview" ? preview.currentUser : app.account;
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
            <NavLink to={to} key={to} end={to === "/"}>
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
              <Search size={17} aria-hidden />
            </button>
          </form>
          <div className="site-account-menu">
            <button
              ref={toggle}
              className="site-account"
              data-signed-in={identity ? "true" : undefined}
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
                  <UserRound className="site-account-icon" size={24} />
                  <Menu className="site-menu-icon" size={24} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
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
                Cài đặt kết nối
              </button>
            </div>
            <div className="site-drawer-account">
              <Link
                to={identity ? "/profile" : "/dang-nhap"}
                onClick={() => setOpenAt("")}
              >
                {identity ? "Hồ sơ của bạn" : "Đăng nhập"}
              </Link>
              {identity && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenAt("");
                    navigate("/", { replace: true });
                    if (app.mode === "preview") preview.logout();
                    else
                      void app
                        .logoutApiSession()
                        .catch(() =>
                          app.notify(
                            "Không xác nhận được đăng xuất trên máy chủ.",
                            "error",
                          ),
                        );
                  }}
                >
                  Đăng xuất
                </button>
              )}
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
