import type { ReactNode } from "react";

export interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6">
      <h2 className="text-base font-semibold text-[var(--color-ink)]">{title}</h2>
      <p className="max-w-prose text-sm text-[var(--color-ink-muted)]">{description}</p>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
