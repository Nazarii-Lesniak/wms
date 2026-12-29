import { SandboxResetSection } from "@/modules/sandbox";
import {
  countOwnedCustomWarehouses,
  listAccessibleWarehouses,
  RoleClampedSync,
  WarehouseSettingsClient,
} from "@/modules/warehouses";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseSettingsPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });

  const [accessibleResult, ownedCustomWarehouseCount] = await Promise.all([
    listAccessibleWarehouses(session.user.id, { limit: 100 }),
    countOwnedCustomWarehouses(session.user.id),
  ]);

  const accessibleWarehouses = accessibleResult.ok
    ? accessibleResult.value.items.map((item) => ({
        id: item.warehouse.id,
        name: item.warehouse.name,
        isOwner: item.membership.isOwner,
        isSandbox: item.warehouse.isSandbox,
      }))
    : [];

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <WarehouseSettingsClient
        locale={locale}
        warehouseId={context.warehouse.id}
        initialName={context.warehouse.name}
        initialAddress={context.warehouse.address ?? ""}
        isOwner={context.isOwner}
        isSandbox={context.warehouse.isSandbox}
        activeRole={context.activeRole}
        accessibleWarehouses={accessibleWarehouses}
        ownedCustomWarehouseCount={ownedCustomWarehouseCount}
        sandboxResetSlot={
          context.isOwner && context.warehouse.isSandbox ? (
            <SandboxResetSection warehouseId={context.warehouse.id} locale={locale} />
          ) : null
        }
      />
    </>
  );
}
