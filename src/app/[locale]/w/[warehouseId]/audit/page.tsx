import { getTranslations } from "next-intl/server";
import { CampaignsDirectoryClient, listCycleCountCampaigns } from "@/modules/audit";
import { listSkus } from "@/modules/catalog";
import { listBins, listZones } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function AuditCampaignsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
  searchParams: Promise<{ status?: string; skuId?: string; search?: string; after?: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const query = await searchParams;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [campaignsResult, binsResult, zonesResult, skusResult] = await Promise.all([
    listCycleCountCampaigns({
      warehouseId,
      callerUserId: session.user.id,
      status: query.status ?? null,
      skuId: query.skuId ?? null,
      search: query.search ?? null,
      after: query.after ?? null,
      limit: 50,
    }),
    listBins(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listZones(session.user.id, warehouseId, { limit: 100 }),
    listSkus(session.user.id, warehouseId, { isActive: true, limit: 100 }),
  ]);

  if (!campaignsResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <CampaignsDirectoryClient
        warehouseId={warehouseId}
        locale={locale}
        activeRole={context.activeRole}
        initialItems={campaignsResult.value.items as never}
        initialStatus={query.status ?? ""}
        initialSearch={query.search ?? ""}
        storageBins={
          binsResult.ok
            ? binsResult.value.items
                .filter((bin) => bin.zoneType === "storage")
                .map((bin) => ({ id: bin.id, label: bin.canonicalAddress }))
            : []
        }
        storageZones={
          zonesResult.ok
            ? zonesResult.value.items
                .filter((zone) => zone.zoneType === "storage")
                .map((zone) => ({ id: zone.id, label: `${zone.code} — ${zone.displayName}` }))
            : []
        }
        skus={
          skusResult.ok
            ? skusResult.value.items.map((sku) => ({
                id: sku.id,
                label: `${sku.skuCode} — ${sku.name}`,
              }))
            : []
        }
      />
    </>
  );
}
