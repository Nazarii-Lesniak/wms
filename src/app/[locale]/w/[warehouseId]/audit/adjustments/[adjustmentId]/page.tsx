import { getTranslations } from "next-intl/server";
import { AdjustmentReviewClient, getDiscrepancyAdjustment } from "@/modules/audit";
import { listBins } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function AuditAdjustmentDetailPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; adjustmentId: string }>;
}) {
  const { locale: rawLocale, warehouseId, adjustmentId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [detailResult, binsResult] = await Promise.all([
    getDiscrepancyAdjustment({
      warehouseId,
      callerUserId: session.user.id,
      adjustmentId,
    }),
    listBins(session.user.id, warehouseId, {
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

  const quarantineBins = binsResult.ok
    ? binsResult.value.items
        .filter((bin) => bin.zoneType === "quarantine")
        .map((bin) => ({ id: bin.id, canonicalAddress: bin.canonicalAddress }))
    : [];

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <AdjustmentReviewClient
        warehouseId={warehouseId}
        locale={locale}
        activeRole={context.activeRole}
        currentUserId={session.user.id}
        detail={detailResult.value as never}
        quarantineBins={quarantineBins}
      />
    </>
  );
}
