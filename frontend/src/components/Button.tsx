import type { ButtonHTMLAttributes } from "react";

export function Button({
  tone = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "secondary" | "ghost" | "danger";
}) {
  return <button className={`button ${tone} ${className}`} {...props} />;
}
