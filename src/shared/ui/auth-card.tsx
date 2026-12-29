import { ArrowLeft } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { RackLoopLogo } from "./rackloop-logo";

export interface AuthCardProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly backHref?: string;
  readonly backLabel?: string;
  readonly headerAction?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}

export function AuthCard({
  title,
  subtitle,
  backHref,
  backLabel,
  headerAction,
  children,
  footer,
}: AuthCardProps) {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[var(--color-surface-muted)] px-4 py-6">
      <div className="w-full max-w-sm rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {backHref ? (
              <Link
                href={backHref as Route}
                aria-label={backLabel ?? "Back"}
                title={backLabel}
                className="inline-flex min-h-11 min-w-11 -ml-2 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : null}
            <RackLoopLogo variant="static" size="sm" showWordmark />
          </div>
          {headerAction}
        </div>
        <div className="mb-4 space-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-[var(--color-ink)]">{title}</h1>
          {subtitle ? <p className="text-sm text-[var(--color-ink-muted)]">{subtitle}</p> : null}
        </div>
        <div className="space-y-3">{children}</div>
        {footer ? (
          <div className="mt-5 border-t border-[var(--color-border)] pt-3.5 text-center text-sm text-[var(--color-ink-muted)]">
            {footer}
          </div>
        ) : null}
      </div>
    </main>
  );
}
