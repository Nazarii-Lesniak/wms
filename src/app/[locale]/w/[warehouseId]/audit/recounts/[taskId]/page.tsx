import { getTranslations } from "next-intl/server";
import {
  BlindCountTerminalClient,
  listBlindCountSimulateScanCatalog,
  listBlindRecountTasks,
} from "@/modules/audit";
import { listBins } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function AuditRecountTerminalPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string; taskId: string }>;
  searchParams: Promise<{ claimToken?: string }>;
}) {
  const { locale: rawLocale, warehouseId, taskId } = await params;
  const query = await searchParams;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [tasksResult, catalogResult, binsResult] = await Promise.all([
    listBlindRecountTasks({ warehouseId, callerUserId: session.user.id, limit: 100 }),
    listBlindCountSimulateScanCatalog({ warehouseId, callerUserId: session.user.id, taskId }),
    listBins(session.user.id, warehouseId, { limit: 100 }),
  ]);

  if (!tasksResult.ok || !catalogResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  const task = (tasksResult.value.items as readonly Record<string, unknown>[]).find(
    (item) => item.id === taskId,
  );
  if (!task) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  const binId = String(task.sourceBinId ?? "");
  const matchedBin = binsResult.ok
    ? binsResult.value.items.find((bin) => bin.id === binId)
    : undefined;

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <BlindCountTerminalClient
        warehouseId={warehouseId}
        locale={locale}
        taskId={taskId}
        claimToken={query.claimToken ?? String(task.claimToken ?? "")}
        binCanonicalAddress={
          catalogResult.value.assignedBinBarcode ||
          matchedBin?.canonicalAddress ||
          binId.slice(0, 8)
        }
        sameAuditorRecountBadge={Boolean(task.priorAuditorUserId === session.user.id)}
        catalogItems={catalogResult.value.items}
      />
    </>
  );
}
