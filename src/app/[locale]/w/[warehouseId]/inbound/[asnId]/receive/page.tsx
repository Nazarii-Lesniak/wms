import { getTranslations } from "next-intl/server";
import { DockReceivingClient, getAsnDetail } from "@/modules/inbound";
import { listBins, listZones } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseAsnReceivePage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; asnId: string }>;
}) {
  const { locale: rawLocale, warehouseId, asnId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [asnResult, zonesResult, binsResult] = await Promise.all([
    getAsnDetail(session.user.id, warehouseId, asnId),
    listZones(session.user.id, warehouseId, { limit: 100 }),
    listBins(session.user.id, warehouseId, { isActive: true, isFrozen: false, limit: 100 }),
  ]);

  if (!asnResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  const zoneTypeById = new Map(
    zonesResult.ok ? zonesResult.value.items.map((z) => [z.id, z.zoneType]) : [],
  );
  const allBins = binsResult.ok ? binsResult.value.items : [];
  const receivingBins = allBins
    .filter((b) => zoneTypeById.get(b.zoneId) === "receiving")
    .map((b) => ({ id: b.id, label: b.canonicalAddress }));
  const quarantineBins = allBins
    .filter((b) => zoneTypeById.get(b.zoneId) === "quarantine")
    .map((b) => ({ id: b.id, label: b.canonicalAddress }));

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <DockReceivingClient
        warehouseId={warehouseId}
        locale={locale}
        asn={asnResult.value}
        receivingBins={receivingBins}
        quarantineBins={quarantineBins}
      />
    </div>
  );
}
