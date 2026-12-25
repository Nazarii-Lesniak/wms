import { SandboxResetSection } from "@/modules/sandbox";
import { RoleClampedSync, WarehouseSettingsClient } from "@/modules/warehouses";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseSettingsPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <WarehouseSettingsClient
        locale={locale}
        warehouseId={context.warehouse.id}
        initialName={context.warehouse.name}
        initialAddress={context.warehouse.address ?? ""}
        initialTimezone={context.warehouse.timezone}
        isOwner={context.isOwner}
        isSandbox={context.warehouse.isSandbox}
        activeRole={context.activeRole}
        sandboxResetSlot={
          context.isOwner && context.warehouse.isSandbox ? (
            <SandboxResetSection warehouseId={context.warehouse.id} locale={locale} />
          ) : null
        }
      />
    </>
  );
}
