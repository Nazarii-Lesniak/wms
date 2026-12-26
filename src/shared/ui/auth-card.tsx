import type { ReactNode } from "react";
import { RackLoopLogo } from "./rackloop-logo";

export interface AuthCardProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly headerAction?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}

export function AuthCard({ title, subtitle, headerAction, children, footer }: AuthCardProps) {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[var(--color-surface-muted)] px-4 py-8">
      <div className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-sm">
        <div className="mb-6 flex items-center justify-between gap-3">
          <RackLoopLogo variant="static" size="sm" showWordmark />
          {headerAction}
        </div>
        <div className="mb-5 space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--color-ink)]">{title}</h1>
          {subtitle ? <p className="text-sm text-[var(--color-ink-muted)]">{subtitle}</p> : null}
        </div>
        <div className="space-y-4">{children}</div>
        {footer ? (
          <div className="mt-6 border-t border-[var(--color-border)] pt-4 text-center text-sm text-[var(--color-ink-muted)]">
            {footer}
          </div>
        ) : null}
      </div>
    </main>
  );
}
