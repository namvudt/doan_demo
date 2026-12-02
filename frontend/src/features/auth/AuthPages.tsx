import { AuthLayout } from "../../layouts/AuthLayout";
import { useState, type FormEvent } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useApp } from "../../app/AppContext";
import { usePreview } from "../../preview/PreviewProvider";
import { PreviewValidationError } from "../../preview/types";
import { Button } from "../../components/Button";
import { Field, StatusCard } from "../../ui/Ui";

function safeReturnTo(value: unknown) {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//")
    ? value
    : "/chat";
}

function AuthConnectionStatus() {
  const { capabilitiesError, refreshCapabilities } = useApp();
  return (
    <AuthLayout
      eyebrow="API INTEGRATION"
      title="Kết nối tài khoản"
      description="Kiểm tra các phương thức truy cập do backend cung cấp."
    >
      {capabilitiesError ? (
        <StatusCard kind="error" title="Không kết nối được backend">
          <p>{capabilitiesError}</p>
          <Button tone="secondary" onClick={() => void refreshCapabilities()}>
            Thử lại
          </Button>
        </StatusCard>
      ) : (
        <StatusCard kind="loading" title="Đang kiểm tra tính năng tài khoản…" />
      )}
    </AuthLayout>
  );
}

export function LoginPage() {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const location = useLocation();
  const publicLogin = location.pathname === "/dang-nhap";
  const registerPath = publicLogin ? "/dang-ky" : "/register";
  const returnTo = safeReturnTo(
    (location.state as { from?: string } | null)?.from ??
      (publicLogin ? "/" : undefined),
  );
  const [email, setEmail] = useState(
    app.mode === "preview" ? "user@preview.local" : "",
  );
  const [password, setPassword] = useState(
    app.mode === "preview" ? "Demo123!" : "",
  );
  const [loginChoice, setLoginKind] = useState<"guest" | "account">(
    publicLogin && !new URLSearchParams(location.search).has("khach")
      ? "account"
      : "guest",
  );
  const loginKind = app.capabilities?.features?.accounts
    ? loginChoice
    : "guest";
  const [token, setToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (app.mode === "preview" && preview.isAuthenticated)
    return <Navigate to={returnTo} replace />;
  if (app.mode === "api" && app.apiSession)
    return (
      <AuthLayout
        eyebrow="PHIÊN HIỆN TẠI"
        title="Bạn đang có một phiên truy cập"
        description="Kết thúc phiên hiện tại trước khi đăng nhập bằng danh tính khác."
      >
        <Button
          onClick={() =>
            void app
              .logoutApiSession()
              .then(() => setLoginKind("account"))
              .catch((reason: unknown) =>
                setError(
                  reason instanceof Error
                    ? reason.message
                    : "Không đăng xuất được.",
                ),
              )
          }
        >
          Đăng xuất phiên hiện tại
        </Button>
        <p>
          <Link to="/profile">Giữ phiên và mở hồ sơ</Link>
        </p>
        {error && <p role="alert">{error}</p>}
      </AuthLayout>
    );

  if (app.mode === "api" && !app.capabilities) return <AuthConnectionStatus />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (app.mode === "preview") {
        preview.login({ email, password });
      } else if (loginKind === "account") {
        await app.loginAccount(email, password);
        setPassword("");
      } else if (token.trim()) {
        await app.attachGuestToken(token.trim());
        setToken("");
      } else {
        await app.createGuestSession("Heritage Web");
      }
      navigate(returnTo, { replace: true });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Không thể tiếp tục.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      eyebrow={app.mode === "preview" ? "UI PREVIEW" : "API INTEGRATION"}
      title={
        app.mode === "preview"
          ? "Đăng nhập"
          : loginKind === "account"
            ? "Đăng nhập tài khoản"
            : "Truy cập phiên khách"
      }
      description={
        app.mode === "preview"
          ? "Chỉ dùng danh tính giả bên dưới. Mật khẩu không được lưu hoặc gửi đến backend."
          : loginKind === "account"
            ? "Đăng nhập để dùng lại hội thoại và di sản đã lưu trên các thiết bị."
            : "Tạo phiên khách hoặc đăng nhập tài khoản để tiếp tục."
      }
      footer={
        app.mode === "preview" ? (
          <p>
            Bạn chưa có tài khoản?{" "}
            <Link to={registerPath} state={location.state}>
              Đăng ký ngay
            </Link>
          </p>
        ) : (
          <p>
            {app.capabilities?.features?.accounts ? (
              <Link to={registerPath} state={location.state}>
                Đăng ký tài khoản
              </Link>
            ) : (
              "Tài khoản chưa được backend này hỗ trợ."
            )}
          </p>
        )
      }
    >
      {app.mode === "api" && app.capabilities?.features?.accounts && (
        <div className="button-row">
          <Button
            tone={loginKind === "guest" ? "primary" : "secondary"}
            onClick={() => {
              setLoginKind("guest");
              setError("");
            }}
          >
            Phiên khách
          </Button>
          <Button
            tone={loginKind === "account" ? "primary" : "secondary"}
            onClick={() => {
              setLoginKind("account");
              setError("");
            }}
          >
            Tài khoản
          </Button>
        </div>
      )}
      <form
        className="form-stack"
        onSubmit={submit}
        noValidate={app.mode === "preview"}
      >
        {app.mode === "preview" ? (
          <>
            <Field
              label="Email mô phỏng"
              hint="user@preview.local hoặc admin@preview.local"
            >
              <input
                type="email"
                value={email}
                placeholder="Nhập email"
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Mật khẩu mô phỏng" hint="Demo123!">
              <span className="input-with-action">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  placeholder="Nhập mật khẩu"
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off"
                  required
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </Field>
            <div className="form-row-between">
              <span className="muted small">Không dùng thông tin thật.</span>
              <Link to="/forgot-password">Quên mật khẩu?</Link>
            </div>
          </>
        ) : loginKind === "account" ? (
          <>
            <Field label="Email tài khoản">
              <input
                type="email"
                value={email}
                placeholder="Nhập email"
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="username"
                required
              />
            </Field>
            <Field label="Mật khẩu tài khoản">
              <input
                type="password"
                value={password}
                placeholder="Nhập mật khẩu"
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </Field>
          </>
        ) : (
          <>
            {app.capabilities?.session_bootstrap_required ? (
              <StatusCard kind="warning" title="Backend yêu cầu bootstrap">
                Trình duyệt không được nhận bootstrap token. Hãy dán guest
                access token do operator cấp.
              </StatusCard>
            ) : (
              <StatusCard kind="info" title="Có thể tạo phiên khách">
                Phiên mới chỉ sở hữu ảnh và lịch sử run của chính phiên đó. Đăng
                xuất sẽ thu hồi phiên và hủy run đang hoạt động.
              </StatusCard>
            )}
            <Field
              label="Guest access token (nếu đã được cấp)"
              hint="Chỉ giữ trong bộ nhớ tab; không ghi vào URL hoặc localStorage."
            >
              <span className="input-with-action">
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  autoComplete="off"
                />
                <KeyRound size={17} />
              </span>
            </Field>
          </>
        )}
        {error && (
          <p className="form-alert" role="alert">
            {error}
          </p>
        )}
        <Button
          type="submit"
          disabled={
            busy ||
            (app.mode === "api" &&
              loginKind === "guest" &&
              app.capabilities?.session_bootstrap_required &&
              !token.trim())
          }
        >
          {busy
            ? "Đang xác thực…"
            : app.mode === "preview"
              ? "Đăng nhập Preview"
              : loginKind === "account"
                ? "Đăng nhập tài khoản"
                : token.trim()
                  ? "Dùng token được cấp"
                  : "Tạo phiên khách"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const location = useLocation();
  const loginPath = location.pathname === "/dang-ky" ? "/dang-nhap" : "/login";
  const [values, setValues] = useState({
    fullName: "",
    email: "",
    password: "",
    passwordConfirmation: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update =
    (key: keyof typeof values) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setValues((current) => ({ ...current, [key]: event.target.value }));

  if (app.mode === "api" && !app.capabilities) return <AuthConnectionStatus />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setErrors({});
    try {
      if (app.mode === "preview") preview.register(values);
      else {
        if (values.password !== values.passwordConfirmation)
          throw new Error("Hai mật khẩu chưa khớp.");
        await app.registerAccount(
          values.fullName,
          values.email,
          values.password,
        );
        setValues((current) => ({
          ...current,
          password: "",
          passwordConfirmation: "",
        }));
      }
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from ? safeReturnTo(from) : "/profile", { replace: true });
    } catch (reason) {
      if (reason instanceof PreviewValidationError) setErrors(reason.fields);
      setError(
        reason instanceof Error
          ? reason.message
          : "Không thể tạo hồ sơ mô phỏng.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      eyebrow={app.mode === "preview" ? "HỒ SƠ MÔ PHỎNG" : "TÀI KHOẢN"}
      title="Đăng ký"
      description={
        app.mode === "preview"
          ? "Luồng này chỉ hoạt động trong UI Preview; không tạo tài khoản hoặc gửi email thật."
          : "Tạo tài khoản trên backend. Mật khẩu cần ít nhất 12 ký tự."
      }
      footer={
        <p>
          Bạn đã có tài khoản?{" "}
          <Link to={loginPath} state={location.state}>
            Đăng nhập ngay
          </Link>
        </p>
      }
    >
      {app.mode === "api" && !app.capabilities?.features?.accounts ? (
        <StatusCard kind="warning" title="Đăng ký chưa được API hỗ trợ">
          Backend chỉ có phiên khách.{" "}
          <Link to="/login">Đi đến truy cập phiên khách</Link>.
        </StatusCard>
      ) : (
        <form
          className="form-stack"
          onSubmit={submit}
          noValidate={app.mode === "preview"}
        >
          <Field
            label={
              app.mode === "preview"
                ? "Họ và tên mô phỏng"
                : "Tên hiển thị tài khoản"
            }
            error={errors.fullName}
          >
            <input
              value={values.fullName}
              placeholder="Nhập tên của bạn"
              onChange={update("fullName")}
              aria-invalid={Boolean(errors.fullName)}
              autoComplete={app.mode === "api" ? "name" : "off"}
              required
              maxLength={app.mode === "api" ? 80 : undefined}
            />
          </Field>
          <Field
            label={
              app.mode === "preview" ? "Email mô phỏng" : "Email tài khoản"
            }
            error={errors.email}
          >
            <input
              type="email"
              value={values.email}
              placeholder="Nhập email"
              onChange={update("email")}
              aria-invalid={Boolean(errors.email)}
              autoComplete={app.mode === "api" ? "email" : "off"}
              required
              maxLength={254}
            />
          </Field>
          <div className="form-grid-2">
            <Field
              label={
                app.mode === "preview"
                  ? "Mật khẩu mô phỏng"
                  : "Mật khẩu tài khoản"
              }
              error={errors.password}
            >
              <input
                type="password"
                value={values.password}
                placeholder="Nhập mật khẩu"
                onChange={update("password")}
                aria-invalid={Boolean(errors.password)}
                autoComplete={app.mode === "api" ? "new-password" : "off"}
                required
                minLength={app.mode === "api" ? 12 : undefined}
                maxLength={app.mode === "api" ? 128 : undefined}
              />
            </Field>
            <Field
              label="Xác nhận mật khẩu"
              error={errors.passwordConfirmation}
            >
              <input
                type="password"
                value={values.passwordConfirmation}
                placeholder="Nhập lại mật khẩu"
                onChange={update("passwordConfirmation")}
                aria-invalid={Boolean(errors.passwordConfirmation)}
                autoComplete={app.mode === "api" ? "new-password" : "off"}
                required
                maxLength={app.mode === "api" ? 128 : undefined}
              />
            </Field>
          </div>
          <p className="small muted">
            Tài khoản công khai luôn bắt đầu với vai trò người dùng; không thể
            tự chọn quản trị viên.
          </p>
          {error && (
            <p className="form-alert" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {busy
              ? "Đang tạo…"
              : app.mode === "preview"
                ? "Tạo hồ sơ Preview"
                : "Tạo tài khoản"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const app = useApp();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <AuthLayout
      eyebrow="KHÔI PHỤC"
      title="Quên mật khẩu"
      description="Màn hình mô phỏng để kiểm tra trạng thái giao diện; không có email nào được gửi."
    >
      {app.mode !== "preview" ? (
        <StatusCard
          kind="warning"
          title="Backend không có API khôi phục mật khẩu"
        >
          Hãy dùng guest access token do operator cấp hoặc tạo phiên khách nếu
          được phép.
        </StatusCard>
      ) : sent ? (
        <StatusCard kind="success" title="Đã mô phỏng gửi hướng dẫn">
          Không có email thật được gửi. Bạn có thể mở{" "}
          <Link to="/reset-password?token=preview-reset">màn hình đặt lại</Link>
          .
        </StatusCard>
      ) : (
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (email.includes("@")) setSent(true);
          }}
        >
          <Field label="Email mô phỏng">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="off"
            />
          </Field>
          <Button type="submit">Mô phỏng gửi hướng dẫn</Button>
        </form>
      )}
      <div className="auth-footer">
        <p>
          <Link to="/login">Trở lại đăng nhập</Link>
        </p>
      </div>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const app = useApp();
  const [params] = useSearchParams();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState(false);
  const validToken = params.get("token") === "preview-reset";
  return (
    <AuthLayout
      eyebrow="ĐẶT LẠI"
      title="Đặt mật khẩu mới"
      description="Chỉ mô phỏng trạng thái thành công, hết hạn và xác thực biểu mẫu."
    >
      {app.mode !== "preview" ? (
        <StatusCard kind="warning" title="Không có API đặt lại mật khẩu" />
      ) : !validToken ? (
        <StatusCard
          kind="error"
          title="Liên kết mô phỏng không hợp lệ hoặc đã hết hạn"
        >
          <Link to="/forgot-password">Yêu cầu lại</Link>
        </StatusCard>
      ) : done ? (
        <StatusCard kind="success" title="Đã đổi mật khẩu mô phỏng">
          <Link to="/login">Trở lại đăng nhập</Link>
        </StatusCard>
      ) : (
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (password.length >= 8 && password === confirmation)
              setDone(true);
          }}
        >
          <Field
            label="Mật khẩu mới"
            error={
              password && password.length < 8
                ? "Cần ít nhất 8 ký tự."
                : undefined
            }
          >
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field
            label="Xác nhận mật khẩu"
            error={
              confirmation && confirmation !== password
                ? "Hai mật khẩu chưa khớp."
                : undefined
            }
          >
            <input
              type="password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <Button type="submit">Đổi mật khẩu mô phỏng</Button>
        </form>
      )}
    </AuthLayout>
  );
}
