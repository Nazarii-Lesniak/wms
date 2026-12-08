import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/modules/auth";
import {
  getWarehouseShellContext,
  isUpcomingModuleAllowedForRole,
  isValidUpcomingModule,
} from "@/modules/warehouses";
import { EmptyState, ErrorAlert, StatusBadge } from "@/shared/ui";

export const dynamic = "force-dynamic";

export default async function UpcomingModulePage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; module: string }>;
}) {
  const { locale, warehouseId, module: moduleSegment } = await params;

  if (!isValidUpcomingModule(moduleSegment)) {
    notFound();
  }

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
  const allowed = isUpcomingModuleAllowedForRole(context.activeRole, moduleSegment);

  if (!allowed) {
    return (
      <div className="max-w-xl space-y-4">
        <ErrorAlert variant="warning" message={t("errors.FORBIDDEN")} />
        <Link
          href={`/${locale}/w/${warehouseId}`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)]"
        >
          {t("shell.nav.items.overview")}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
          {t(`shell.nav.items.${moduleSegment}`)}
        </h1>
        <StatusBadge variant="neutral">{t("common.comingSoon")}</StatusBadge>
        <StatusBadge variant="info">{t(`roles.${context.activeRole}`)}</StatusBadge>
      </div>
      <EmptyState
        title={t("shell.placeholderTitle")}
        description={t("shell.placeholderDescription")}
        action={
          <Link
            href={`/${locale}/w/${warehouseId}`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
          >
            {t("shell.nav.items.overview")}
          </Link>
        }
      />
    </div>
  );
}
