import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/modules/auth";
import { getWarehouseShellContext } from "@/modules/warehouses";
import { StatusBadge } from "@/shared/ui";

export const dynamic = "force-dynamic";

export default async function WarehouseOverviewPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale, warehouseId } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const contextOutcome = await getWarehouseShellContext(session.user.id, warehouseId);
  if (!contextOutcome.ok) {
    redirect(`/${locale}/onboarding`);
  }

  const context = contextOutcome.value;
  const t = await getTranslations();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {context.warehouse.name}
          </h1>
          {context.warehouse.address ? (
            <p className="text-sm text-[var(--color-ink-muted)]">{context.warehouse.address}</p>
          ) : null}
        </div>
        <StatusBadge variant="info">{t(`roles.${context.activeRole}`)}</StatusBadge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
            {t("shell.overviewActiveRole")}
          </p>
          <p className="mt-2 text-lg font-semibold text-[var(--color-ink)]">
            {t(`roles.${context.activeRole}`)}
          </p>
        </div>

        <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
            {t("shell.overviewSeats")}
          </p>
          <p className="mt-2 text-lg font-semibold tabular-nums text-[var(--color-ink)]">
            {context.seatsUsed} / {context.seatsLimit}
          </p>
        </div>

        <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
            {t("onboarding.timezoneLabel")}
          </p>
          <p className="mt-2 text-lg font-semibold text-[var(--color-ink)]">
            {context.warehouse.timezone}
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("shell.overviewQuickLinks")}
        </h2>
        <div className="flex flex-wrap gap-3">
          {context.activeRole === "system_administrator" ? (
            <Link
              href={`/${locale}/w/${warehouseId}/staff`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
            >
              {t("shell.nav.items.staff")}
            </Link>
          ) : null}
          <Link
            href={`/${locale}/w/${warehouseId}/settings`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("shell.nav.items.settings")}
          </Link>
        </div>
      </section>
    </div>
  );
}
