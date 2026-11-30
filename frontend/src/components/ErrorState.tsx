import type { ReactNode } from "react";
import { StatusCard } from "../ui/Ui";

export function ErrorState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <StatusCard kind="error" title={title}>
      {children}
    </StatusCard>
  );
}
