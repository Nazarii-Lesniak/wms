import { getTranslations } from "next-intl/server";
import { listBlindRecountTasks, RecountQueueClient } from "@/modules/audit";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function AuditRecountsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
  searchParams: Promise<{ status?: string; after?: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const query = await searchParams;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const result = await listBlindRecountTasks({
    warehouseId,
    callerUserId: session.user.id,
    status: query.status ?? null,
    after: query.after ?? null,
    limit: 50,
  });

  if (!result.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <RecountQueueClient
        warehouseId={warehouseId}
        locale={locale}
        activeRole={context.activeRole}
        currentUserId={session.user.id}
        initialItems={result.value.items as never}
        initialStatus={query.status ?? ""}
      />
    </>
  );
}
