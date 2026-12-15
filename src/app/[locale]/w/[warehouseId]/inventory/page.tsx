import { getTranslations } from "next-intl/server";
import { getSkuDetail, listSkus } from "@/modules/catalog";
import {
  type InventorySelectItem,
  listStockQuants,
  parseStockSearchParams,
  StockListClient,
} from "@/modules/inventory";
import { listBins, listZones } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseInventoryPage({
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

  const filters = parseStockSearchParams(resolvedSearchParams);

  const [quantsResult, binsResult, zonesResult, skusResult] = await Promise.all([
    listStockQuants(session.user.id, warehouseId, { ...filters, limit: 50 }),
    listBins(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listZones(session.user.id, warehouseId, { limit: 100 }),
    listSkus(session.user.id, warehouseId, { isActive: true, limit: 100 }),
  ]);

  if (!quantsResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("inventory.errors.resourceNotFound")} />
      </div>
    );
  }

  const bins: InventorySelectItem[] = binsResult.ok
    ? binsResult.value.items.map((b) => ({
        id: b.id,
        label: b.canonicalAddress,
        storageMode: b.storageMode,
      }))
    : [];
  const zones: InventorySelectItem[] = zonesResult.ok
    ? zonesResult.value.items.map((z) => ({ id: z.id, label: `${z.code} — ${z.displayName}` }))
    : [];
  const skus: InventorySelectItem[] = skusResult.ok
    ? skusResult.value.items.map((s) => ({ id: s.id, label: `${s.skuCode} — ${s.name}` }))
    : [];

  const batches: InventorySelectItem[] = [];
  const packagings: InventorySelectItem[] = [];
  if (skusResult.ok) {
    const detailResults = await Promise.all(
      skusResult.value.items
        .slice(0, 20)
        .map((s) => getSkuDetail(session.user.id, warehouseId, s.id)),
    );
    for (const detail of detailResults) {
      if (!detail.ok) continue;
      for (const batchRow of detail.value.batches) {
        batches.push({
          id: batchRow.batch.id,
          label: batchRow.batch.batchNumber,
          skuId: detail.value.sku.id,
          expiryDate: batchRow.batch.expiryDate,
        });
      }
      for (const packagingTier of detail.value.packagingTiers) {
        if (!packagingTier.isActive) continue;
        packagings.push({
          id: packagingTier.id,
          label: `${packagingTier.tierName} (${packagingTier.baseUomMultiplier}×)`,
          skuId: detail.value.sku.id,
          multiplier: packagingTier.baseUomMultiplier,
        });
      }
    }
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <StockListClient
        locale={locale}
        warehouseId={warehouseId}
        activeRole={context.activeRole}
        quants={quantsResult.value.items}
        reconciliation={quantsResult.value.reconciliation}
        unplacedCommitmentsCount={quantsResult.value.unplacedCommitmentsCount}
        bins={bins}
        zones={zones}
        skus={skus}
        batches={batches}
        packagings={packagings}
        activeFilters={filters}
        hasNext={quantsResult.value.hasNext}
        nextCursor={quantsResult.value.nextCursor}
        hasPrev={quantsResult.value.hasPrev}
        prevCursor={quantsResult.value.prevCursor}
      />
    </>
  );
}
