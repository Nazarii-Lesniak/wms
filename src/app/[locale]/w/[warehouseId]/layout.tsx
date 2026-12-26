import type { Metadata } from "next";
import type { ReactNode } from "react";
import { WorkspaceShellClient } from "@/modules/warehouses";
import { PollingQueryProvider } from "@/shared/polling";
import { PRIVATE_ROBOTS } from "@/shared/seo/metadata";
import { requireWorkspacePageContext } from "./workspace-guard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: PRIVATE_ROBOTS };

export default async function WarehouseLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: true,
  });

  return (
    <PollingQueryProvider>
      <WorkspaceShellClient
        locale={locale}
        userDisplayName={session.user.displayName}
        userUsername={session.user.username}
        warehouseId={context.warehouse.id}
        warehouseName={context.warehouse.name}
        isOwner={context.isOwner}
        activeRole={context.activeRole}
        switchableRoles={context.switchableRoles}
        roleClamped={context.roleClamped}
        activeWorkBanner={context.activeWorkBanner}
        accessibleWarehouses={context.accessibleWarehouses.map((item) => ({
          id: item.warehouse.id,
          name: item.warehouse.name,
          isOwner: item.membership.isOwner,
          isSandbox: item.warehouse.isSandbox,
        }))}
        ownedCustomWarehouseCount={context.ownedCustomWarehouseCount}
      >
        {children}
      </WorkspaceShellClient>
    </PollingQueryProvider>
  );
}
