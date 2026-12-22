import { getTranslations } from "next-intl/server";
import { getSkuDetail, listPartners, listSkus } from "@/modules/catalog";
import { listOutboundOrders, OutboundOrdersDirectory } from "@/modules/outbound";
import { listWarehouseTasks } from "@/modules/tasks";
import { listBins } from "@/modules/topology";
import { listWarehouseOperationalMembers, RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseOutboundPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [
    ordersResult,
    partnersResult,
    skusResult,
    quarantineBinsResult,
    membersResult,
    inProgressTasksResult,
    boundPendingTasksResult,
  ] = await Promise.all([
    listOutboundOrders(session.user.id, warehouseId, { limit: 50 }),
    listPartners(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listSkus(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listBins(session.user.id, warehouseId, {
      zoneType: "quarantine",
      isActive: true,
      isFrozen: false,
      limit: 50,
    }),
    listWarehouseOperationalMembers(session.user.id, warehouseId, {
      role: "picker",
      limit: 100,
    }),
    listWarehouseTasks(session.user.id, warehouseId, { status: "in_progress", limit: 100 }),
    listWarehouseTasks(session.user.id, warehouseId, { status: "bound_pending", limit: 100 }),
  ]);

  if (!ordersResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  const partners = partnersResult.ok
    ? partnersResult.value.items
        .filter((partner) => partner.roleType === "customer" || partner.roleType === "both")
        .map((partner) => ({
          id: partner.id,
          name: partner.name,
          roleType: partner.roleType,
        }))
    : [];

  const skus = skusResult.ok
    ? await Promise.all(
        skusResult.value.items.map(async (sku) => {
          const detail = await getSkuDetail(session.user.id, warehouseId, sku.id);
          const packagings = detail.ok
            ? detail.value.packagingTiers
                .filter((packaging) => packaging.isActive)
                .map((packaging) => ({
                  id: packaging.id,
                  name: packaging.tierName,
                  baseUomMultiplier: packaging.baseUomMultiplier,
                }))
            : [];
          return {
            id: sku.id,
            code: sku.skuCode,
            name: sku.name,
            baseUom: sku.baseUom,
            packagings,
          };
        }),
      )
    : [];

  const activeTasks = [
    ...(inProgressTasksResult.ok ? inProgressTasksResult.value.items : []),
    ...(boundPendingTasksResult.ok ? boundPendingTasksResult.value.items : []),
  ];
  const busyUserIds = new Set(
    activeTasks
      .filter((task) => task.assignedToUserId)
      .map((task) => task.assignedToUserId as string),
  );

  const freeWorkers = membersResult.ok
    ? membersResult.value
        .filter((member) => !busyUserIds.has(member.userId))
        .map((member) => ({
          id: member.userId,
          label: member.displayName || member.email,
        }))
    : [];

  const quarantineBins = quarantineBinsResult.ok
    ? quarantineBinsResult.value.items.map((bin) => ({
        id: bin.id,
        code: bin.canonicalAddress,
      }))
    : [];

  const canWrite = context.activeRole === "wms_operator";
  const canSupervisor = context.activeRole === "warehouse_manager";

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <OutboundOrdersDirectory
        warehouseId={warehouseId}
        locale={locale}
        initialOrders={ordersResult.value.items}
        partners={partners}
        skus={skus}
        quarantineBins={quarantineBins}
        freeWorkers={freeWorkers}
        activeRole={context.activeRole}
        canWrite={canWrite}
        canSupervisor={canSupervisor}
      />
    </div>
  );
}
