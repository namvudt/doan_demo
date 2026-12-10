import { AuthLayout } from "../../layouts/AuthLayout";
import { useState, type ChangeEvent, type FormEvent } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { ApiError } from "../../api/contracts";
import { useApp } from "../../app/AppContext";
import { usePreview } from "../../preview/PreviewProvider";
import { PreviewValidationError } from "../../preview/types";
import { Button } from "../../components/Button";
import { Field, StatusCard } from "../../ui/Ui";

function safeReturnTo(value: unknown) {
  return typeof value === "string" && /^\/(?![\\/])/.test(value) ? value : "/";
}

export function LoginPage() {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (params.has("khach"))
    return <Navigate to="/phien-khach" state={location.state} replace />;
  if (app.mode === "preview" ? preview.isAuthenticated : app.account)
    return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (app.mode === "preview") preview.login({ email, password });
      else await app.loginAccount(email.trim(), password);
      navigate("/", { replace: true });
    } catch (reason) {
      setError(
        reason instanceof PreviewValidationError ||
          (reason instanceof ApiError && reason.status === 401)
          ? "Email hoặc mật khẩu không đúng."
          : reason instanceof ApiError && reason.status === 429
            ? "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau."
            : "Không thể đăng nhập. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      className="account-auth-card"
      title="Đăng nhập"
      footer={
        <p>
          Bạn chưa có tài khoản? <Link to="/dang-ky">Đăng ký ngay</Link>
        </p>
      }
    >
      <form className="form-stack" onSubmit={submit}>
        <Field label="Email">
          <input
            name="email"
            type="email"
            autoComplete="username"
            placeholder="Nhập email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={254}
            required
          />
        </Field>
        <Field label="Mật khẩu">
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </Field>
        {error && (
          <p className="form-alert" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy || app.restoringIdentity}>
          {busy ? "Đang đăng nhập…" : "Đăng nhập"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const app = useApp();
  const preview = usePreview();
  const navigate = useNavigate();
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
    (key: keyof typeof values) => (event: ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setValues((current) => ({ ...current, [key]: value }));
      setErrors((current) => ({ ...current, [key]: "" }));
    };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const passwordLength = Array.from(values.password).length;
    const validation: Record<string, string> = {};
    if (app.mode === "api") {
      if (!values.fullName.trim())
        validation.fullName = "Hãy nhập tên của bạn.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()))
        validation.email = "Hãy nhập email hợp lệ.";
      if (passwordLength < 12)
        validation.password = "Mật khẩu cần ít nhất 12 ký tự.";
      if (passwordLength > 128)
        validation.password = "Mật khẩu chỉ được tối đa 128 ký tự.";
      if (values.password !== values.passwordConfirmation)
        validation.passwordConfirmation = "Hai mật khẩu chưa khớp.";
    }
    setErrors(validation);
    if (Object.keys(validation).length) return;

    setBusy(true);
    try {
      if (app.mode === "preview") preview.register(values);
      else
        await app.registerAccount(
          values.fullName.trim(),
          values.email.trim(),
          values.password,
        );
      navigate("/", { replace: true });
    } catch (reason) {
      if (reason instanceof PreviewValidationError) setErrors(reason.fields);
      else if (reason instanceof ApiError && reason.status === 409)
        setErrors({ email: "Email này đã được đăng ký." });
      else setError("Không thể đăng ký. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      className="account-auth-card"
      title="Đăng ký"
      footer={
        <p>
          Bạn đã có tài khoản? <Link to="/dang-nhap">Đăng nhập ngay</Link>
        </p>
      }
    >
      <form className="form-stack" onSubmit={submit} noValidate>
        <Field label="Tên hiển thị" error={errors.fullName}>
          <input
            name="name"
            autoComplete="name"
            placeholder="Nhập tên của bạn"
            value={values.fullName}
            onChange={update("fullName")}
            aria-invalid={Boolean(errors.fullName)}
            maxLength={80}
            required
          />
        </Field>
        <Field label="Email" error={errors.email}>
          <input
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Nhập email"
            value={values.email}
            onChange={update("email")}
            aria-invalid={Boolean(errors.email)}
            maxLength={254}
            required
          />
        </Field>
        <Field label="Mật khẩu" error={errors.password}>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Nhập mật khẩu"
            value={values.password}
            onChange={update("password")}
            aria-invalid={Boolean(errors.password)}
            required
          />
        </Field>
        <Field label="Xác nhận mật khẩu" error={errors.passwordConfirmation}>
          <input
            name="confirm-password"
            type="password"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu"
            value={values.passwordConfirmation}
            onChange={update("passwordConfirmation")}
            aria-invalid={Boolean(errors.passwordConfirmation)}
            required
          />
        </Field>
        {error && (
          <p className="form-alert" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy || app.restoringIdentity}>
          {busy ? "Đang đăng ký…" : "Đăng ký"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export function GuestAccessPage() {
  const app = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = safeReturnTo(
    (location.state as { from?: string } | null)?.from,
  );
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const needsToken = app.capabilities?.session_bootstrap_required;

  if (app.apiSession || app.mode === "preview")
    return <Navigate to={returnTo} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (needsToken) await app.attachGuestToken(token.trim());
      else await app.createGuestSession("Khách");
      navigate(returnTo, { replace: true });
    } catch {
      setError(
        needsToken
          ? "Mã phiên khách đã hết hạn hoặc không hợp lệ."
          : "Không thể mở phiên khách. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Phiên khách">
      <form className="form-stack" onSubmit={submit}>
        {needsToken && (
          <Field label="Mã phiên khách đã cấp">
            <input
              value={token}
              onChange={(event) => setToken(event.target.value)}
              type="password"
              autoComplete="off"
              required
            />
          </Field>
        )}
        {error && (
          <p className="form-alert" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy || app.restoringIdentity}>
          {busy ? "Đang mở…" : "Tiếp tục với tư cách khách"}
        </Button>
      </form>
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
      description={app.mode === "preview" ? "Luồng khôi phục mô phỏng." : undefined}
    >
      {app.mode !== "preview" ? (
        <StatusCard
          kind="warning"
          title="Khôi phục mật khẩu chưa khả dụng"
        />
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
