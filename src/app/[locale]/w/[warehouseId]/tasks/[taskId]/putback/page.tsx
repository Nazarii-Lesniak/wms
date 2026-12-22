import { getTranslations } from "next-intl/server";
import { getWarehouseTaskDetail, PutbackTerminal } from "@/modules/tasks";
import { listBins } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function PutbackTaskPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; taskId: string }>;
}) {
  const { locale: rawLocale, warehouseId, taskId } = await params;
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
    getWarehouseTaskDetail(session.user.id, warehouseId, taskId),
    listBins(session.user.id, warehouseId, {
      zoneType: "storage",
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

  if (
    detailResult.value.assignedToUserId &&
    detailResult.value.assignedToUserId !== session.user.id
  ) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.FORBIDDEN")} />
      </div>
    );
  }

  const storageBins = binsResult.ok
    ? binsResult.value.items.map((bin) => ({ id: bin.id, label: bin.canonicalAddress }))
    : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <PutbackTerminal
        warehouseId={warehouseId}
        locale={locale}
        task={detailResult.value}
        storageBins={storageBins}
      />
    </div>
  );
}
