import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bookmark,
  CalendarDays,
  ChevronRight,
  CircleUserRound,
  History,
  LogOut,
} from "lucide-react";
import { useApp } from "../../app/AppContext";
import { Button } from "../../components/Button";
import { usePreview } from "../../preview/PreviewProvider";
import { Field } from "../../ui/Ui";
import { ProfilePasswordCard } from "./ProfilePasswordCard";
import "./profile.css";

const previewRoleLabels = {
  guest: "Khách",
  user: "Thành viên",
  admin: "Quản trị viên",
};

type ProfileActivity = {
  accountId: string;
  saved?: number;
  conversations?: number;
};

function ProfileNameForm({
  displayName,
  onSave,
}: {
  displayName: string;
  onSave(name: string): Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const value = draft ?? displayName;
  const name = value.trim();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || name === displayName) return;
    if (!name) {
      setError("Hãy nhập tên hiển thị.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(name);
      setDraft(null);
    } catch {
      setError("Chưa lưu được thay đổi. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="profile-card profile-edit"
      aria-labelledby="profile-edit-title"
    >
      <h2 id="profile-edit-title">Chỉnh sửa hồ sơ</h2>
      <form className="form-stack" onSubmit={submit}>
        <Field label="Tên hiển thị">
          <input
            name="display-name"
            value={value}
            onChange={(event) => {
              setDraft(event.target.value);
              setError("");
            }}
            autoComplete="name"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "profile-error" : undefined}
            maxLength={80}
            required
          />
        </Field>
        {error && (
          <p className="form-alert" id="profile-error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={saving || name === displayName}>
          {saving ? "Đang lưu…" : "Lưu thay đổi"}
        </Button>
      </form>
    </section>
  );
}

export function ProfilePage() {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const previewUser = app.mode === "preview" ? preview.currentUser : null;
  const account = app.mode === "api" ? app.account : null;
  const displayName = account?.display_name ?? previewUser?.fullName;
  const email = account?.email ?? previewUser?.email;
  const joinedAt = account?.created_at ?? previewUser?.createdAt;
  const initials = displayName
    ?.trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toLocaleUpperCase("vi-VN");
  const [signingOut, setSigningOut] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [activity, setActivity] = useState<ProfileActivity>();
  const accountId = account?.account_id;
  const canCountSaved = app.capabilities?.features?.heritage_favorites;
  const canCountConversations = app.capabilities?.features?.conversations;
  const { product } = app;

  useEffect(() => {
    if (!accountId || (!canCountSaved && !canCountConversations)) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.allSettled([
      canCountSaved ? product.favorites(signal, 1) : undefined,
      canCountConversations ? product.conversations(signal, 0, 1) : undefined,
    ]).then(([saved, conversations]) => {
      if (!signal.aborted) {
        setActivity({
          accountId,
          saved: saved.status === "fulfilled" ? saved.value?.total : undefined,
          conversations:
            conversations.status === "fulfilled"
              ? conversations.value?.total
              : undefined,
        });
      }
    });
    return () => controller.abort();
  }, [accountId, canCountConversations, canCountSaved, product]);

  const accountActivity =
    activity?.accountId === accountId ? activity : undefined;
  const savedCount = previewUser
    ? preview.favoriteHeritages.length
    : accountActivity?.saved;

  async function saveName(name: string) {
    if (previewUser) preview.updateProfile({ fullName: name });
    else await app.updateAccountName(name);
    app.notify("Đã lưu thay đổi.");
  }

  async function logout() {
    setSigningOut(true);
    try {
      if (app.mode === "preview") preview.logout();
      else await app.logoutApiSession();
      navigate("/login", { replace: true });
    } catch {
      app.notify("Chưa xác nhận được đăng xuất. Vui lòng thử lại.", "error");
    } finally {
      setSigningOut(false);
    }
  }

  const logoutLabel = signingOut ? "Đang đăng xuất…" : "Đăng xuất";

  return (
    <div className="public-content profile-page">
      <h1>Hồ sơ cá nhân</h1>
      <header className="profile-identity">
        <span className="profile-avatar" aria-hidden>
          {initials || <CircleUserRound size={32} />}
        </span>
        <div className="profile-identity-text">
          <h2>{displayName || "Khách"}</h2>
          {email && <p>{email}</p>}
          {joinedAt && (
            <p className="profile-joined">
              <CalendarDays size={16} aria-hidden />
              <span>
                Tham gia ngày{" "}
                <time dateTime={joinedAt}>
                  {new Date(joinedAt).toLocaleDateString("vi-VN")}
                </time>
              </span>
            </p>
          )}
        </div>
      </header>

      {displayName ? (
        <div className="profile-layout">
          <div className="profile-settings" key={accountId ?? previewUser?.id}>
            <ProfileNameForm displayName={displayName} onSave={saveName} />
            {account && (
              <ProfilePasswordCard
                onChangePassword={app.changeAccountPassword}
              />
            )}
          </div>
          <section
            className="profile-card profile-actions"
            aria-label="Tác vụ tài khoản"
          >
            <Link className="profile-action" to="/bo-suu-tap">
              <span className="profile-action-icon" aria-hidden>
                <Bookmark size={20} />
              </span>
              <span className="profile-action-copy">
                Mục đã lưu
                {savedCount !== undefined && (
                  <small>{savedCount} di tích</small>
                )}
              </span>
              <ChevronRight size={16} aria-hidden />
            </Link>
            <Link className="profile-action" to="/hoi-dap/lich-su">
              <span className="profile-action-icon" aria-hidden>
                <History size={20} />
              </span>
              <span className="profile-action-copy">
                Lịch sử hỏi đáp
                {accountActivity?.conversations !== undefined && (
                  <small>{accountActivity.conversations} cuộc trò chuyện</small>
                )}
              </span>
              <ChevronRight size={16} aria-hidden />
            </Link>
            <button
              className="profile-action"
              type="button"
              disabled={signingOut}
              onClick={logout}
            >
              <span className="profile-action-icon" aria-hidden>
                <LogOut size={20} />
              </span>
              {logoutLabel}
            </button>
          </section>
        </div>
      ) : (
        <section className="profile-card profile-guest">
          <h2>Đăng nhập để mở hồ sơ</h2>
          <p>Lưu di tích yêu thích và xem lại những câu hỏi của bạn.</p>
          <div className="button-row">
            <Link className="button primary" to="/dang-nhap">
              Đăng nhập
            </Link>
            <Link className="button secondary" to="/dang-ky">
              Đăng ký
            </Link>
            {app.apiSession && (
              <Button tone="ghost" onClick={logout} disabled={signingOut}>
                <LogOut size={16} aria-hidden /> {logoutLabel}
              </Button>
            )}
          </div>
        </section>
      )}

      {previewUser && (
        <details className="profile-card profile-preview">
          <summary>Công cụ thử nghiệm</summary>
          <div
            className="button-row"
            aria-label="Vai trò thử nghiệm"
            role="group"
          >
            {(["guest", "user", "admin"] as const).map((role) => (
              <Button
                key={role}
                tone={preview.currentRole === role ? "primary" : "secondary"}
                aria-pressed={preview.currentRole === role}
                onClick={() => {
                  setPreviewError("");
                  try {
                    preview.switchRole(role);
                  } catch {
                    setPreviewError("Chưa chuyển được vai trò thử nghiệm.");
                  }
                }}
              >
                {previewRoleLabels[role]}
              </Button>
            ))}
            <Button
              tone="ghost"
              onClick={() => {
                if (window.confirm("Khôi phục dữ liệu thử nghiệm về ban đầu?"))
                  preview.resetPreview();
              }}
            >
              Đặt lại dữ liệu thử nghiệm
            </Button>
          </div>
          {previewError && (
            <p className="form-alert" role="alert">
              {previewError}
            </p>
          )}
        </details>
      )}
    </div>
  );
}
