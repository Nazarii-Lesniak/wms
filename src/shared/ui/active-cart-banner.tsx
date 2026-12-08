"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "./button";

export interface ActiveCartBannerItem {
  readonly kind: "task" | "cart";
  readonly owningRole: string;
  readonly summary: string;
  readonly resumePath: string;
}

export interface ActiveCartBannerProps {
  readonly banner: ActiveCartBannerItem | null;
  readonly title: string;
  readonly resumeLabel: string;
  readonly pending?: boolean;
  readonly onResume: (banner: ActiveCartBannerItem) => void;
}

export function ActiveCartBanner({
  banner,
  title,
  resumeLabel,
  pending = false,
  onResume,
}: ActiveCartBannerProps) {
  if (!banner) {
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
          <p className="break-words text-xs opacity-90">{banner.summary}</p>
        </div>
      </div>
      <Button
        variant="secondary"
        pending={pending}
        onClick={() => onResume(banner)}
        className="shrink-0"
      >
        {resumeLabel}
      </Button>
    </div>
  );
}
