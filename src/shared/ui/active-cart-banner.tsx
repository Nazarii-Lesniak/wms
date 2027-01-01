"use client";

import { AlertTriangle, ArrowRight } from "lucide-react";
import { Button } from "./button";

export interface ActiveCartBannerItem {
  readonly kind: "task" | "cart";
  readonly owningRole: string;
  readonly roleLabel?: string;
  readonly summary: string;
  readonly resumeLabel?: string;
  readonly resumePath: string;
}

export interface ActiveCartBannerProps {
  readonly banner?: ActiveCartBannerItem | null;
  readonly items?: readonly ActiveCartBannerItem[];
  readonly title: string;
  readonly resumeLabel: string;
  readonly pending?: boolean;
  readonly onResume: (banner: ActiveCartBannerItem) => void;
}

export function ActiveCartBanner({
  banner,
  items,
  title,
  resumeLabel,
  pending = false,
  onResume,
}: ActiveCartBannerProps) {
  const resolvedItems: readonly ActiveCartBannerItem[] =
    items !== undefined ? items : banner ? [banner] : [];

  if (resolvedItems.length === 0) {
    return null;
  }

  if (resolvedItems.length === 1) {
    const single = resolvedItems[0];
    if (!single) {
      return null;
    }
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] px-4 py-3 text-sm text-[var(--color-warning)] sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">{title}</p>
            <p className="break-words text-xs opacity-90">
              {single.roleLabel ? `${single.roleLabel} · ${single.summary}` : single.summary}
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          pending={pending}
          onClick={() => onResume(single)}
          className="shrink-0"
        >
          <span>{single.resumeLabel ?? resumeLabel}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-multi-role-banner="true"
      className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] px-4 py-3 text-sm text-[var(--color-warning)]"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-semibold">{title}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {resolvedItems.map((item) => (
          <div
            key={`${item.owningRole}:${item.kind}:${item.resumePath}`}
            className="flex min-w-0 flex-1 basis-64 items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-warning)]/30 bg-[var(--color-surface)]/80 px-3 py-2 text-[var(--color-ink)]"
          >
            <div className="min-w-0">
              {item.roleLabel ? (
                <p className="truncate text-xs font-semibold text-[var(--color-ink)]">
                  {item.roleLabel}
                </p>
              ) : null}
              <p className="truncate text-xs text-[var(--color-ink-muted)]">{item.summary}</p>
            </div>
            <Button
              variant="secondary"
              pending={pending}
              onClick={() => onResume(item)}
              className="shrink-0 px-2.5 text-xs"
            >
              <span>{item.resumeLabel ?? resumeLabel}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
