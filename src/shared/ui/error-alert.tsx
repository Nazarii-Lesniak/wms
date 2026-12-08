import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import type { ReactNode } from "react";

export type ErrorAlertVariant = "info" | "warning" | "error";

export interface ErrorAlertProps {
  readonly variant?: ErrorAlertVariant;
  readonly title?: string;
  readonly message: string;
  readonly action?: ReactNode;
}

const STYLES: Readonly<Record<ErrorAlertVariant, string>> = {
  info: "border-[var(--color-info)]/30 bg-[var(--color-info-surface)] text-[var(--color-info)]",
  warning:
    "border-[var(--color-warning)]/30 bg-[var(--color-warning-surface)] text-[var(--color-warning)]",
  error:
    "border-[var(--color-danger)]/30 bg-[var(--color-danger-surface)] text-[var(--color-danger)]",
};

export function ErrorAlert({ variant = "error", title, message, action }: ErrorAlertProps) {
  const Icon = variant === "info" ? Info : variant === "warning" ? AlertTriangle : AlertCircle;

  return (
    <div
      role="alert"
      className={`flex flex-col gap-2 rounded-[var(--radius-md)] border px-3.5 py-3 text-sm ${STYLES[variant]}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          {title ? <p className="font-semibold">{title}</p> : null}
          <p className="break-words leading-snug">{message}</p>
        </div>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
