import { getTranslations } from "next-intl/server";
import { getOutboundOrderDetail, PackerTerminal } from "@/modules/outbound";
import { listBins } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function OutboundPackPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; orderId: string }>;
}) {
  const { locale: rawLocale, warehouseId, orderId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  if (context.activeRole !== "packer") {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.FORBIDDEN")} />
      </div>
    );
  }

  const [detailResult, binsResult] = await Promise.all([
    getOutboundOrderDetail(session.user.id, warehouseId, orderId),
    listBins(session.user.id, warehouseId, {
      zoneType: "expedition",
      isActive: true,
      isFrozen: false,
      limit: 100,
    }),
  ]);

  if (!detailResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  const expeditionBins = binsResult.ok
    ? binsResult.value.items.map((bin) => ({ id: bin.id, code: bin.canonicalAddress }))
    : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <PackerTerminal
        warehouseId={warehouseId}
        locale={locale}
        initialDetail={detailResult.value}
        expeditionBins={expeditionBins}
      />
    </div>
  );
}
