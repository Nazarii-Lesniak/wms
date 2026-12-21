import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DockReceivingClient, getAsnDetail, listActiveSkuPackaging } from "@/modules/inbound";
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

  if (context.activeRole !== "receiver") {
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

  const [asnResult, zonesResult, binsResult, packagingResult] = await Promise.all([
    getAsnDetail(session.user.id, warehouseId, asnId),
    listZones(session.user.id, warehouseId, { limit: 100 }),
    listBins(session.user.id, warehouseId, { isActive: true, isFrozen: false, limit: 100 }),
    listActiveSkuPackaging(session.user.id, warehouseId),
  ]);

  if (!asnResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
        <Link
          href={`/${locale}/w/${warehouseId}/inbound/${asnId}/receive`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("inbound.retry")}
        </Link>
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
  const packagingOptions = packagingResult.ok ? packagingResult.value : [];

  const warehouseLocalDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: context.warehouse.timezone,
  }).format(new Date());

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <DockReceivingClient
        warehouseId={warehouseId}
        locale={locale}
        asn={asnResult.value}
        receivingBins={receivingBins}
        quarantineBins={quarantineBins}
        packagingOptions={packagingOptions}
        warehouseLocalDate={warehouseLocalDate}
      />
    </div>
  );
}
