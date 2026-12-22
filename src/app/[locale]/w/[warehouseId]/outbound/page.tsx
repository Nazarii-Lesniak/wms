import { getTranslations } from "next-intl/server";
import { listPartners, listSkus } from "@/modules/catalog";
import { listOutboundOrders, OutboundOrdersDirectory } from "@/modules/outbound";
import { listBins } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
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

  const [ordersResult, partnersResult, skusResult, quarantineBinsResult] = await Promise.all([
    listOutboundOrders(session.user.id, warehouseId, { limit: 50 }),
    listPartners(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listSkus(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listBins(session.user.id, warehouseId, {
      zoneType: "quarantine",
      isActive: true,
      isFrozen: false,
      limit: 50,
    }),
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
    ? skusResult.value.items.map((sku) => ({
        id: sku.id,
        code: sku.skuCode,
        name: sku.name,
        baseUom: sku.baseUom,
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
        activeRole={context.activeRole}
        canWrite={canWrite}
        canSupervisor={canSupervisor}
      />
    </div>
  );
}
