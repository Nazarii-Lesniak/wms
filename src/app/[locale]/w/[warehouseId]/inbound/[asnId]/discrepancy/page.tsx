import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DiscrepancyReviewClient, getAsnDetail } from "@/modules/inbound";
import { listWarehouseTasks } from "@/modules/tasks";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseAsnDiscrepancyPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; asnId: string }>;
}) {
  const { locale: rawLocale, warehouseId, asnId } = await params;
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

  const [asnResult, tasksResult] = await Promise.all([
    getAsnDetail(session.user.id, warehouseId, asnId),
    listWarehouseTasks(session.user.id, warehouseId, { limit: 100 }),
  ]);

  if (!asnResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
        <Link
          href={`/${locale}/w/${warehouseId}/inbound/${asnId}/discrepancy`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("inbound.retry")}
        </Link>
      </div>
    );
  }

  const asnSkuIds = new Set(asnResult.value.lines.map((line) => line.skuId));
  const spawnedTasks = tasksResult.ok
    ? tasksResult.value.items
        .filter((task) => task.sourceOrigin === "inbound_receipt" && asnSkuIds.has(task.skuId))
        .map((task) => ({
          id: task.id,
          skuCode: task.skuCode,
          sourceBinAddress: task.sourceBinAddress,
          targetBinAddress: task.targetBinAddress,
          quantity: task.quantity,
          status: task.status,
        }))
    : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <DiscrepancyReviewClient
        warehouseId={warehouseId}
        locale={locale}
        asn={asnResult.value}
        spawnedTasks={spawnedTasks}
      />
    </div>
  );
}
