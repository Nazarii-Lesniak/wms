import { getTranslations } from "next-intl/server";
import { getOutboundOrderDetail, PickingTerminal } from "@/modules/outbound";
import { listBins } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function OutboundPickPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; orderId: string }>;
}) {
  const { locale: rawLocale, warehouseId, orderId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  if (context.activeRole !== "picker") {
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
      zoneType: "packing",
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

  const activePickTask = detailResult.value.tasks?.find(
    (task) => task.taskType === "pick" && task.status === "in_progress",
  );
  if (activePickTask?.assignedToUserId && activePickTask.assignedToUserId !== session.user.id) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.FORBIDDEN")} />
      </div>
    );
  }

  const packingBins = binsResult.ok
    ? binsResult.value.items.map((bin) => ({ id: bin.id, code: bin.canonicalAddress }))
    : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <PickingTerminal
        warehouseId={warehouseId}
        locale={locale}
        initialDetail={detailResult.value}
        packingBins={packingBins}
      />
    </div>
  );
}
