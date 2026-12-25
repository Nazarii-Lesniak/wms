import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { RackLoopLogo, StatusBadge } from "@/shared/ui";

export default async function LocaleNotFoundPage() {
  const t = await getTranslations();

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[var(--color-surface-muted)] px-4 py-12">
      <div className="w-full max-w-md space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <RackLoopLogo variant="static" size="sm" showWordmark />
          <StatusBadge variant="warning">{t("recovery.notFoundBadge")}</StatusBadge>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
            {t("recovery.notFoundTitle")}
          </h1>
          <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
            {t("recovery.notFoundDescription")}
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
        >
          {t("recovery.returnHome")}
        </Link>
      </div>
    </main>
  );
}
