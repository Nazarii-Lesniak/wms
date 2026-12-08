"use client";

import { CheckCircle2, Info, X } from "lucide-react";

export interface ToastProps {
  readonly message: string | null;
  readonly variant?: "success" | "info";
  readonly onDismiss?: () => void;
  readonly closeLabel?: string;
}

export function Toast({
  message,
  variant = "success",
  onDismiss,
  closeLabel = "Close",
}: ToastProps) {
  if (!message) {
    return null;
  }

  const Icon = variant === "success" ? CheckCircle2 : Info;

  return (
    <output
      aria-live="polite"
      className="fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-4 py-3 text-sm text-[var(--color-ink)] shadow-lg"
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${
          variant === "success" ? "text-[var(--color-success)]" : "text-[var(--color-info)]"
        }`}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 break-words">{message}</span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={closeLabel}
          className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </output>
  );
}
