import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  isUpcomingModuleAllowedForRole,
  isValidUpcomingModule,
  RoleClampedSync,
} from "@/modules/warehouses";
import { EmptyState, ErrorAlert, StatusBadge } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function UpcomingModulePage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; module: string }>;
}) {
  const { locale: rawLocale, warehouseId, module: moduleSegment } = await params;

  if (!isValidUpcomingModule(moduleSegment)) {
    notFound();
  }

  const { locale, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();
  const allowed = isUpcomingModuleAllowedForRole(context.activeRole, moduleSegment);

  if (!allowed) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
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
      <RoleClampedSync pending={context.roleClamped} />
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
