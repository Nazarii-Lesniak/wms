import type { ReactNode } from "react";

export type StatusBadgeVariant = "neutral" | "info" | "success" | "warning" | "danger";

export interface StatusBadgeProps {
  readonly variant?: StatusBadgeVariant;
  readonly children: ReactNode;
}

const BADGE_CLASSES: Readonly<Record<StatusBadgeVariant, string>> = {
  neutral:
    "bg-[var(--color-surface-muted)] text-[var(--color-ink-muted)] border-[var(--color-border)]",
  info: "bg-[var(--color-info-surface)] text-[var(--color-info)] border-[var(--color-info)]/25",
  success:
    "bg-[var(--color-success-surface)] text-[var(--color-success)] border-[var(--color-success)]/25",
  warning:
    "bg-[var(--color-warning-surface)] text-[var(--color-warning)] border-[var(--color-warning)]/25",
  danger:
    "bg-[var(--color-danger-surface)] text-[var(--color-danger)] border-[var(--color-danger)]/25",
};

const DOT_CLASSES: Readonly<Record<StatusBadgeVariant, string>> = {
  neutral: "bg-[var(--color-ink-muted)]",
  info: "bg-[var(--color-info)]",
  success: "bg-[var(--color-success)]",
  warning: "bg-[var(--color-warning)]",
  danger: "bg-[var(--color-danger)]",
};

export function StatusBadge({ variant = "neutral", children }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-2 py-0.5 text-xs font-medium ${BADGE_CLASSES[variant]}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[variant]}`}
        aria-hidden="true"
      />
      <span>{children}</span>
    </span>
  );
}
