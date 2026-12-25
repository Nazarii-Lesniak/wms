import { getTranslations } from "next-intl/server";
import { getOperationalOverview, OperationalOverviewClient } from "@/modules/analytics";
import { SandboxResetSection } from "@/modules/sandbox";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "./workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseOverviewPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const overviewOutcome = await getOperationalOverview(warehouseId, session.user.id);
  if (!overviewOutcome.ok) {
    return (
      <div className="space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.INTERNAL_ERROR")} />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <OperationalOverviewClient
        locale={locale}
        warehouseId={context.warehouse.id}
        warehouseName={context.warehouse.name}
        initialData={overviewOutcome.value}
        sandboxResetSlot={
          context.isOwner && context.warehouse.isSandbox ? (
            <SandboxResetSection warehouseId={context.warehouse.id} locale={locale} />
          ) : null
        }
      />
    </>
  );
}
