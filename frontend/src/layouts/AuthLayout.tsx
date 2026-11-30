import type { ReactNode } from "react";

export function AuthLayout({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <h1 id="auth-title">{title}</h1>
      <p className="auth-description">
        <strong>{eyebrow}</strong> · {description}
      </p>
      {children}
      {footer && <div className="auth-footer">{footer}</div>}
    </section>
  );
}
