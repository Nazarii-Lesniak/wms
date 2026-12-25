import { AnalyticalDashboardClient, getAnalyticalDashboard } from "@/modules/analytics";
import { RoleClampedSync } from "@/modules/warehouses";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseAnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
  searchParams: Promise<{ periodDays?: string; deadStockDays?: string; baseUom?: string }>;
}) {
  const [{ locale: rawLocale, warehouseId }, query] = await Promise.all([params, searchParams]);
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });

  if (context.activeRole !== "warehouse_manager" && context.activeRole !== "system_administrator") {
    return (
      <>
        <RoleClampedSync pending={context.roleClamped} />
        <AnalyticalDashboardClient
          locale={locale}
          warehouseId={warehouseId}
          initialData={null}
          accessDenied
        />
      </>
    );
  }

  const outcome = await getAnalyticalDashboard(warehouseId, session.user.id, {
    periodDays: query.periodDays,
    deadStockDays: query.deadStockDays,
    baseUom: query.baseUom,
    refresh: false,
  });

  if (!outcome.ok) {
    const reason = outcome.error.details?.reason;
    const errorKey =
      reason === "analytics.unsupported_filter"
        ? "errors.reasons.analytics_unsupported_filter"
        : "errors.INTERNAL_ERROR";

    return (
      <>
        <RoleClampedSync pending={context.roleClamped} />
        <AnalyticalDashboardClient
          locale={locale}
          warehouseId={warehouseId}
          initialData={null}
          initialErrorKey={errorKey}
        />
      </>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <AnalyticalDashboardClient
        locale={locale}
        warehouseId={warehouseId}
        initialData={outcome.value}
      />
    </>
  );
}
