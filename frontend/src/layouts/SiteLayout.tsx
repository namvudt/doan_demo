import { useLayoutEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { ConnectionDialog } from "../components/ConnectionDialog";
import { Footer } from "../components/Footer";
import { SiteHeader } from "../components/SiteHeader";

export function SiteLayout() {
  const { pathname } = useLocation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const auth = [
    "/dang-nhap",
    "/dang-ky",
    "/phien-khach",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
  ].includes(pathname);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className={auth ? "site-shell site-auth" : "site-shell"}>
      <a href="#main-content" className="skip-link">
        Đến nội dung chính
      </a>
      <SiteHeader onOpenSettings={() => setSettingsOpen(true)} />
      <main id="main-content" className={auth ? "site-auth-main" : undefined}>
        <Outlet />
      </main>
      <Footer />
      {settingsOpen && (
        <ConnectionDialog
          onClose={() => setSettingsOpen(false)}
          loginPath="/dang-nhap"
        />
      )}
    </div>
  );
}
