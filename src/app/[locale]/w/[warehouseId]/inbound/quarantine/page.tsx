import { getTranslations } from "next-intl/server";
import { listQuarantineDispositions, QuarantineDispositionClient } from "@/modules/inbound";
import { listStockQuants } from "@/modules/inventory";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseQuarantinePage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [dispositionsResult, stockResult] = await Promise.all([
    listQuarantineDispositions(session.user.id, warehouseId, { limit: 50 }),
    listStockQuants(session.user.id, warehouseId, { limit: 100 }),
  ]);

  if (!dispositionsResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  const quarantineStock = stockResult.ok
    ? stockResult.value.items
        .filter(
          (item) =>
            item.locationType === "bin" &&
            (item.qualityStatus === "defect" || item.qualityStatus === "quarantine") &&
            item.quantityAvailable > 0,
        )
        .map((item) => ({
          key: item.id,
          binId: item.locationId,
          binAddress: item.binCanonicalAddress ?? item.locationId,
          skuId: item.skuId,
          skuCode: item.skuCode,
          skuName: item.skuName,
          batchId: item.batchId,
          qualityStatus: item.qualityStatus as "defect" | "quarantine",
          quantityAvailable: item.quantityAvailable,
        }))
    : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <QuarantineDispositionClient
        warehouseId={warehouseId}
        dispositions={dispositionsResult.value.items}
        quarantineStock={quarantineStock}
      />
    </div>
  );
}
