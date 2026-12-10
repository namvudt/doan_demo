import { lazy, type ComponentType } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAdmin, RequireIdentity } from "./Guards";
import { AdminLayout } from "../layouts/AdminLayout";
import { SiteLayout } from "../layouts/SiteLayout";
import { ProfilePage } from "../features/account/ProfilePage";
import { ForbiddenPage, NotFoundPage } from "./RouteErrors";

const page = <T extends Record<string, unknown>, K extends keyof T>(
  loader: () => Promise<T>,
  name: K,
) =>
  lazy(async () => ({
    default: (await loader())[name] as ComponentType,
  }));
const LoginPage = page(() => import("../features/auth/AuthPages"), "LoginPage");
const GuestAccessPage = page(
  () => import("../features/auth/AuthPages"),
  "GuestAccessPage",
);
const RegisterPage = page(
  () => import("../features/auth/AuthPages"),
  "RegisterPage",
);
const ForgotPasswordPage = page(
  () => import("../features/auth/AuthPages"),
  "ForgotPasswordPage",
);
const ResetPasswordPage = page(
  () => import("../features/auth/AuthPages"),
  "ResetPasswordPage",
);
const HeritageQAForm = page(
  () => import("../features/heritage-qa/pages/HeritageQAForm"),
  "HeritageQAForm",
);
const HeritageQAResult = page(
  () => import("../features/heritage-qa/pages/HeritageQAResult"),
  "HeritageQAResult",
);
const HeritageQAPage = page(
  () => import("../features/heritage-qa/pages/HeritageQAPage"),
  "HeritageQAPage",
);
const HeritageQAHistory = page(
  () => import("../features/heritage-qa/pages/HeritageQAHistory"),
  "HeritageQAHistory",
);
const HeritagesPage = page(
  () => import("../features/heritage/HeritagePages"),
  "HeritagesPage",
);
const HeritageDetailPage = page(
  () => import("../features/heritage/HeritagePages"),
  "HeritageDetailPage",
);
const FavoritesPage = page(
  () => import("../features/account/FavoritesPage"),
  "FavoritesPage",
);
const CatalogPage = page(
  () => import("../features/instruments/CatalogPages"),
  "CatalogPage",
);
const InstrumentDetailPage = page(
  () => import("../features/instruments/CatalogPages"),
  "InstrumentDetailPage",
);
const BoxDetailPage = page(
  () => import("../features/instruments/CatalogPages"),
  "BoxDetailPage",
);
const GameHomePage = page(
  () => import("../features/game/GamePages"),
  "GameHomePage",
);
const GameRegionPage = page(
  () => import("../features/game/GamePages"),
  "GameRegionPage",
);
const GameChallengePage = page(
  () => import("../features/game/GamePages"),
  "GameChallengePage",
);
const GameResultPage = page(
  () => import("../features/game/GamePages"),
  "GameResultPage",
);
const MapPage = page(() => import("../features/map/MapPage"), "MapPage");
const HomePage = page(() => import("../features/home/HomePage"), "HomePage");
const AboutPage = page(
  () => import("../features/about/AboutPage"),
  "AboutPage",
);
const AdminDashboardPage = page(
  () => import("../features/admin/AdminPages"),
  "AdminDashboardPage",
);
const AdminFeedbackPage = page(
  () => import("../features/admin/AdminPages"),
  "AdminFeedbackPage",
);
const AdminHeritagesPage = page(
  () => import("../features/admin/AdminPages"),
  "AdminHeritagesPage",
);
const AdminRunsPage = page(
  () => import("../features/admin/AdminPages"),
  "AdminRunsPage",
);
const AdminSourcesPage = page(
  () => import("../features/admin/AdminPages"),
  "AdminSourcesPage",
);
const AdminUsersPage = page(
  () => import("../features/admin/AdminPages"),
  "AdminUsersPage",
);

export function AppRouter() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />
        <Route path="/gioi-thieu" element={<AboutPage />} />
        <Route path="/dang-nhap" element={<LoginPage />} />
        <Route path="/dang-ky" element={<RegisterPage />} />
        <Route path="/phien-khach" element={<GuestAccessPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/di-san"
          element={<Navigate to="/di-san/di-tich" replace />}
        />
        <Route path="/di-san/di-tich" element={<HeritagesPage />} />
        <Route path="/di-san/di-tich/:slug" element={<HeritageDetailPage />} />
        <Route path="/bo-suu-tap" element={<FavoritesPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="/hoi-dap" element={<HeritageQAPage />} />
        <Route path="/hoi-dap/lich-su" element={<HeritageQAHistory />} />
        <Route
          path="/hoi-dap/lich-su/:conversationId"
          element={<HeritageQAHistory />}
        />
        <Route path="/nhac-cu" element={<CatalogPage />} />
        <Route path="/nhac-cu/:slug" element={<InstrumentDetailPage />} />
        <Route path="/cua-hang" element={<CatalogPage />} />
        <Route path="/cua-hang/:slug" element={<BoxDetailPage />} />
        <Route path="/tro-choi" element={<GameHomePage />} />
        <Route path="/tro-choi/chon-vung" element={<GameRegionPage />} />
        <Route
          path="/tro-choi/:vung/thu-thach"
          element={<GameChallengePage />}
        />
        <Route path="/tro-choi/:vung/ket-qua" element={<GameResultPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/chat" element={<HeritageQAForm />} />
        <Route path="/chat/runs/:runId" element={<HeritageQAResult />} />
        <Route path="/heritages" element={<HeritagesPage />} />
        <Route path="/heritages/:heritageId" element={<HeritageDetailPage />} />
        <Route path="/map" element={<MapPage />} />
        <Route element={<RequireIdentity />}>
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
        <Route path="/forbidden" element={<ForbiddenPage />} />
        <Route element={<RequireAdmin />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route path="heritages" element={<AdminHeritagesPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="sources" element={<AdminSourcesPage />} />
            <Route path="runs" element={<AdminRunsPage />} />
            <Route path="feedback" element={<AdminFeedbackPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
