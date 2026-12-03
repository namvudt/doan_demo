import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut, RotateCcw, UserRound } from "lucide-react";
import { useApp } from "../../app/AppContext";
import { Breadcrumb } from "../../components/Breadcrumb";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { usePreview } from "../../preview/PreviewProvider";
import { Field, StatusCard } from "../../ui/Ui";
import "./account.css";

type ProfileAction = "save" | "refresh" | "logout";

const roleLabels: Record<string, string> = {
  admin: "Quản trị viên",
  editor: "Biên tập viên",
  user: "Thành viên",
  guest: "Khách",
};

export function ProfilePage() {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<ProfileAction>();
  const [error, setError] = useState("");

  const isPreview = app.mode === "preview";
  const previewUser = isPreview ? preview.currentUser : null;
  const session = isPreview ? null : app.apiSession;
  const account = isPreview ? null : app.account;
  const displayName =
    previewUser?.fullName || account?.display_name || session?.label || "Khách";
  const email = previewUser?.email || account?.email;
  const role = previewUser ? preview.currentRole : account?.role || "guest";
  const nameParts = displayName.trim().split(/\s+/);
  const initials = [
    nameParts[0][0],
    nameParts.length > 1 && nameParts.at(-1)?.[0],
  ]
    .filter(Boolean)
    .join("")
    .toLocaleUpperCase("vi");

  const perform = async (
    action: ProfileAction,
    operation: () => void | Promise<void>,
  ) => {
    if (busy) return;
    setBusy(action);
    setError("");
    try {
      await operation();
    } catch (reason) {
      const message =
        reason instanceof Error
          ? reason.message
          : "Thao tác chưa hoàn tất. Hãy thử lại.";
      if (action === "logout") app.notify(message, "error");
      else setError(message);
    } finally {
      setBusy(undefined);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(
      new FormData(event.currentTarget).get("displayName") || "",
    ).trim();
    if (!name) {
      setError("Hãy nhập tên hiển thị.");
      return;
    }
    void perform("save", async () => {
      if (isPreview) {
        preview.updateProfile({ fullName: name });
        app.notify("Đã cập nhật hồ sơ mô phỏng.");
      } else {
        await app.updateAccountName(name);
        app.notify("Đã lưu tên hiển thị trên server.");
      }
    });
  };

  const logout = () =>
    void perform("logout", async () => {
      if (isPreview) preview.logout();
      else await app.logoutApiSession();
      navigate("/dang-nhap", { replace: true });
    });

  return (
    <div className="page-shell site-profile">
      <Breadcrumb to="/" label="Trang chủ" current="Hồ sơ" />
      <header className="site-page-heading account-heading">
        <h1>Hồ sơ của bạn</h1>
        <p>
          {isPreview
            ? "Quản lý thông tin và phiên mô phỏng trong UI Preview."
            : "Quản lý thông tin tài khoản và phiên đăng nhập của bạn."}
        </p>
      </header>
      {previewUser || session ? (
        <div className="profile-columns">
          <section
            className="profile-card profile-identity"
            aria-label="Danh tính"
          >
            <span className="profile-monogram" aria-hidden="true">
              {email ? initials : <UserRound size={34} />}
            </span>
            <h2>{displayName}</h2>
            <p>{email || "Phiên khách"}</p>
            <dl>
              <div>
                <dt>Vai trò</dt>
                <dd>
                  <span className="profile-role">
                    {roleLabels[role] || role}
                  </span>
                </dd>
              </div>
              {previewUser && (
                <div>
                  <dt>Ngày tạo</dt>
                  <dd>
                    {new Date(previewUser.createdAt).toLocaleDateString(
                      "vi-VN",
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <div className="profile-settings">
            {error && (
              <StatusCard kind="error" title="Thao tác chưa hoàn tất">
                {error}
              </StatusCard>
            )}
            {(previewUser || account) && (
              <section className="profile-card">
                <h2>Thông tin tài khoản</h2>
                <form className="form-stack" onSubmit={submit}>
                  <Field label="Tên hiển thị">
                    <input
                      key={`${previewUser?.id || account?.account_id}:${displayName}`}
                      name="displayName"
                      defaultValue={displayName}
                      autoComplete="name"
                      maxLength={80}
                      required
                    />
                  </Field>
                  <Field label="Email">
                    <input value={email || ""} type="email" readOnly />
                  </Field>
                  <Button type="submit" disabled={Boolean(busy)}>
                    {busy === "save"
                      ? "Đang lưu…"
                      : isPreview
                        ? "Lưu trong Preview"
                        : "Lưu thông tin tài khoản"}
                  </Button>
                </form>
              </section>
            )}
            <section className="profile-card">
              <h2>{session ? "Thông tin phiên" : "Phiên Preview"}</h2>
              {session ? (
                <>
                  <dl className="profile-session">
                    <div>
                      <dt>Mã phiên</dt>
                      <dd className="mono">{session.session_id}</dd>
                    </div>
                    <div>
                      <dt>Hết hạn</dt>
                      <dd>
                        {new Date(session.expires_at).toLocaleString("vi-VN")}
                      </dd>
                    </div>
                  </dl>
                  <p className="profile-session-note">
                    {account
                      ? "Thu hồi phiên sẽ đăng xuất thiết bị hiện tại."
                      : "Thu hồi phiên sẽ kết thúc quyền truy cập vào lịch sử của phiên khách này và yêu cầu hủy các lượt hỏi đang chờ hoặc đang chạy."}
                  </p>
                  <div className="button-row">
                    {account && (
                      <Button
                        tone="secondary"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void perform("refresh", app.refreshAccountSession)
                        }
                      >
                        <RotateCcw size={16} />
                        {busy === "refresh"
                          ? "Đang gia hạn…"
                          : "Gia hạn phiên đăng nhập"}
                      </Button>
                    )}
                    <Button
                      tone="danger"
                      onClick={logout}
                      disabled={Boolean(busy)}
                    >
                      <LogOut size={16} />
                      {busy === "logout"
                        ? "Đang thu hồi…"
                        : "Thu hồi và đăng xuất"}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <Field label="Vai trò mô phỏng">
                    <select
                      value={preview.currentRole}
                      onChange={(event) => {
                        const role = event.target.value;
                        if (
                          role !== "guest" &&
                          role !== "user" &&
                          role !== "admin"
                        )
                          return;
                        setError("");
                        try {
                          preview.switchRole(role);
                        } catch (reason) {
                          setError(
                            reason instanceof Error
                              ? reason.message
                              : "Không thể chuyển vai trò.",
                          );
                        }
                      }}
                    >
                      <option value="guest">Khách</option>
                      <option value="user">Thành viên</option>
                      <option value="admin">Quản trị viên</option>
                    </select>
                  </Field>
                  <div className="button-row">
                    <Button
                      tone="secondary"
                      onClick={logout}
                      disabled={Boolean(busy)}
                    >
                      <LogOut size={16} /> Đăng xuất
                    </Button>
                    <Button
                      tone="ghost"
                      onClick={() => {
                        if (
                          window.confirm(
                            "Khôi phục toàn bộ dữ liệu UI Preview về ban đầu?",
                          )
                        )
                          preview.resetPreview();
                      }}
                    >
                      <RotateCcw size={16} /> Đặt lại Preview
                    </Button>
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      ) : (
        <EmptyState title="Chưa đăng nhập" icon={<UserRound size={28} />}>
          <Link to="/dang-nhap" state={{ from: "/profile" }}>
            Đăng nhập
          </Link>{" "}
          để xem hồ sơ.
        </EmptyState>
      )}
    </div>
  );
}
