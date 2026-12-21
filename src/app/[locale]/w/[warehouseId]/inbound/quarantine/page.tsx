import Link from "next/link";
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
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  if (context.activeRole !== "warehouse_manager") {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.FORBIDDEN")} />
        <Link
          href={`/${locale}/w/${warehouseId}/inbound`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("inbound.backToAsns")}
        </Link>
      </div>
    );
  }

  const [dispositionsResult, stockResult] = await Promise.all([
    listQuarantineDispositions(session.user.id, warehouseId, { limit: 50 }),
    listStockQuants(session.user.id, warehouseId, { limit: 100 }),
  ]);

  if (!dispositionsResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
        <Link
          href={`/${locale}/w/${warehouseId}/inbound/quarantine`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("inbound.retry")}
        </Link>
      </div>
    );
  }

  const quarantineStock = stockResult.ok
    ? stockResult.value.items
        .filter(
          (item) =>
            item.locationType === "bin" &&
            item.zoneType === "quarantine" &&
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
          batchNumber: item.batchNumber,
          batchExpiryDate: item.batchExpiryDate,
          isBatchHeld: item.isBatchHeld,
          isBinFrozen: item.isBinFrozen,
          qualityStatus: item.qualityStatus as "defect" | "quarantine",
          quantityAvailable: item.quantityAvailable,
        }))
    : [];

  const warehouseLocalDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: context.warehouse.timezone,
  }).format(new Date());

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <QuarantineDispositionClient
        warehouseId={warehouseId}
        dispositions={dispositionsResult.value.items}
        quarantineStock={quarantineStock}
        warehouseLocalDate={warehouseLocalDate}
      />
    </div>
  );
}
