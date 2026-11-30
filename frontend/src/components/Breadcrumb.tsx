import { Link } from "react-router-dom";

export function Breadcrumb({
  to,
  label,
  current,
}: {
  to: string;
  label: string;
  current: string;
}) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <Link to={to}>{label}</Link>
      <span>/</span>
      <span>{current}</span>
    </nav>
  );
}
