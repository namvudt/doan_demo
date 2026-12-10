import { ChevronDown, Eye, EyeOff, KeyRound } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { ApiError } from "../../api/contracts";
import { Button } from "../../components/Button";

const emptyPasswords = {
  current: "",
  next: "",
  confirmation: "",
};

const passwordFields = [
  { key: "current", label: "Mật khẩu hiện tại", name: "current-password" },
  { key: "next", label: "Mật khẩu mới", name: "new-password" },
  {
    key: "confirmation",
    label: "Xác nhận mật khẩu mới",
    name: "confirm-password",
  },
] as const;

type PasswordField = keyof typeof emptyPasswords;
type PasswordErrors = Partial<Record<PasswordField, string>>;
type PasswordChangeProps = {
  onChangePassword(currentPassword: string, newPassword: string): Promise<void>;
};

function PasswordChangeForm({ onChangePassword }: PasswordChangeProps) {
  const id = useId();
  const [passwords, setPasswords] = useState(emptyPasswords);
  const [visibleField, setVisibleField] = useState<PasswordField | null>(null);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSubmitError("");

    const validation: PasswordErrors = {};
    const nextLength = Array.from(passwords.next).length;
    if (!passwords.current) validation.current = "Hãy nhập mật khẩu hiện tại.";
    else if (Array.from(passwords.current).length > 128)
      validation.current = "Mật khẩu hiện tại tối đa 128 ký tự.";
    if (nextLength < 12) validation.next = "Mật khẩu mới cần ít nhất 12 ký tự.";
    else if (nextLength > 128)
      validation.next = "Mật khẩu mới tối đa 128 ký tự.";
    if (!passwords.confirmation)
      validation.confirmation = "Hãy nhập lại mật khẩu mới.";
    else if (passwords.next !== passwords.confirmation)
      validation.confirmation = "Hai mật khẩu mới chưa khớp.";
    setErrors(validation);
    if (Object.keys(validation).length) return;

    setSaving(true);
    setVisibleField(null);
    try {
      await onChangePassword(passwords.current, passwords.next);
      setPasswords(emptyPasswords);
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "invalid_credentials") {
        setErrors({ current: "Mật khẩu hiện tại không đúng." });
      } else if (
        reason instanceof ApiError &&
        [401, 403].includes(reason.status)
      ) {
        setSubmitError("Vui lòng đăng nhập lại để đổi mật khẩu.");
      } else if (reason instanceof ApiError && reason.status === 429) {
        setSubmitError("Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.");
      } else {
        setSubmitError("Chưa đổi được mật khẩu. Vui lòng thử lại.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="form-stack profile-password-form"
      onSubmit={submit}
      noValidate
    >
      {passwordFields.map(({ key, label, name }) => {
        const inputId = `${id}-${name}`;
        const errorId = `${inputId}-error`;
        const visible = visibleField === key;
        return (
          <div className="field" key={key}>
            <label htmlFor={inputId} className="field-label">
              {label}
            </label>
            <div className="input-with-action">
              <input
                id={inputId}
                type={visible ? "text" : "password"}
                name={name}
                autoComplete={
                  key === "current" ? "current-password" : "new-password"
                }
                value={passwords[key]}
                onChange={(event) => {
                  const value = event.target.value;
                  setPasswords((previous) => ({ ...previous, [key]: value }));
                  setErrors((previous) => ({
                    ...previous,
                    [key]: undefined,
                    confirmation:
                      key === "next" || key === "confirmation"
                        ? undefined
                        : previous.confirmation,
                  }));
                  setSubmitError("");
                }}
                aria-invalid={Boolean(errors[key])}
                aria-describedby={
                  errors[key]
                    ? errorId
                    : key === "next"
                      ? `${id}-rule`
                      : undefined
                }
                disabled={saving}
                required
              />
              <button
                type="button"
                aria-label={`${visible ? "Ẩn" : "Hiện"} ${label.toLocaleLowerCase("vi-VN")}`}
                aria-controls={inputId}
                onClick={() => setVisibleField(visible ? null : key)}
                disabled={saving}
              >
                {visible ? (
                  <EyeOff size={19} aria-hidden />
                ) : (
                  <Eye size={19} aria-hidden />
                )}
              </button>
            </div>
            {errors[key] && (
              <span className="field-error" id={errorId} role="alert">
                {errors[key]}
              </span>
            )}
          </div>
        );
      })}
      <p className="profile-password-note" id={`${id}-rule`}>
        Dùng từ 12 đến 128 ký tự. Sau khi đổi mật khẩu, bạn cần đăng nhập lại
        trên các thiết bị đang dùng.
      </p>
      {submitError && (
        <p className="form-alert" role="alert">
          {submitError}
        </p>
      )}
      <Button type="submit" disabled={saving}>
        {saving ? "Đang đổi mật khẩu…" : "Đổi mật khẩu"}
      </Button>
    </form>
  );
}

export function ProfilePasswordCard({ onChangePassword }: PasswordChangeProps) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className="profile-card profile-password"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span className="profile-action-icon" aria-hidden>
          <KeyRound size={20} />
        </span>
        Đổi mật khẩu
        <ChevronDown size={19} aria-hidden />
      </summary>
      {open && <PasswordChangeForm onChangePassword={onChangePassword} />}
    </details>
  );
}
