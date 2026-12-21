import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { listWarehouseTasks, PutawayQueueClient } from "@/modules/tasks";
import { listBins, listZones } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseTasksPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [tasksResult, zonesResult, binsResult] = await Promise.all([
    listWarehouseTasks(session.user.id, warehouseId, { limit: 50 }),
    listZones(session.user.id, warehouseId, { limit: 100 }),
    listBins(session.user.id, warehouseId, { isActive: true, isFrozen: false, limit: 100 }),
  ]);

  if (!tasksResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
        <Link
          href={`/${locale}/w/${warehouseId}/tasks`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("inbound.retry")}
        </Link>
      </div>
    );
  }

  const storageZoneIds = new Set(
    zonesResult.ok
      ? zonesResult.value.items.filter((z) => z.zoneType === "storage").map((z) => z.id)
      : [],
  );
  const storageBins = binsResult.ok
    ? binsResult.value.items
        .filter((b) => storageZoneIds.has(b.zoneId))
        .map((b) => ({ id: b.id, label: b.canonicalAddress }))
    : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <PutawayQueueClient
        warehouseId={warehouseId}
        locale={locale}
        activeRole={context.activeRole}
        currentUserId={session.user.id}
        initialItems={tasksResult.value.items}
        storageBins={storageBins}
      />
    </div>
  );
}
