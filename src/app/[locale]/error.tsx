"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, ErrorAlert, RackLoopLogo } from "@/shared/ui";

export default function LocaleErrorPage({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  const t = useTranslations();
  const opaqueCode = error.digest?.trim();
  const message = opaqueCode
    ? `${t("recovery.errorDescription")} (${t("recovery.referenceLabel")} ${opaqueCode})`
    : t("recovery.errorDescription");

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[var(--color-surface-muted)] px-4 py-12">
      <div className="w-full max-w-md space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-sm">
        <RackLoopLogo variant="static" size="sm" showWordmark />

        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
          {t("recovery.errorTitle")}
        </h1>

        <ErrorAlert variant="error" message={message} />

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="primary" className="flex-1" onClick={reset}>
            {t("recovery.retry")}
          </Button>
          <Link
            href="/"
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("recovery.returnHome")}
          </Link>
        </div>
      </div>
    </main>
  );
}
