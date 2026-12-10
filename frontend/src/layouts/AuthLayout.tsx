import type { ReactNode } from "react";

export function AuthLayout({
  eyebrow,
  title,
  description,
  children,
  footer,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={className ? `auth-card ${className}` : "auth-card"}
      aria-labelledby="auth-title"
    >
      <h1 id="auth-title">{title}</h1>
      {description && (
        <p className="auth-description">
          {eyebrow && (
            <>
              <strong>{eyebrow}</strong> ·{" "}
            </>
          )}
          {description}
        </p>
      )}
      {children}
      {footer && <div className="auth-footer">{footer}</div>}
    </section>
  );
}
