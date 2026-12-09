import { getTranslations } from "next-intl/server";
import {
  listBins,
  listZones,
  parseTopologyDirectorySearchParams,
  TopologyDirectoryClient,
} from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseTopologyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const resolvedSearchParams = await searchParams;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const parsed = parseTopologyDirectorySearchParams(resolvedSearchParams);

  const [zonesResult, binsResult] = await Promise.all([
    listZones(session.user.id, warehouseId, { limit: 100 }),
    listBins(session.user.id, warehouseId, {
      ...parsed.filters,
      limit: 50,
    }),
  ]);

  if (!zonesResult.ok || !binsResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.reasons.topology_resource_not_found")} />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <TopologyDirectoryClient
        locale={locale}
        warehouseId={warehouseId}
        zones={zonesResult.value.items}
        bins={binsResult.value.items}
        quotaSummary={binsResult.value.quotaSummary}
        capabilities={binsResult.value.capabilities}
        activeFilters={parsed.filters}
        currentQueryString={parsed.normalizedQueryString}
        hasNext={binsResult.value.hasNext}
        nextCursor={binsResult.value.nextCursor}
        invalidQuery={parsed.invalidQuery}
        initialDeletedToast={parsed.deletedBinToast}
        initialReadinessWarningZoneType={parsed.readinessWarningZoneType}
      />
    </>
  );
}
