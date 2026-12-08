import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "@/modules/auth";
import {
  getWarehouseShellContext,
  resolvePostLoginLanding,
  WorkspaceShellClient,
} from "@/modules/warehouses";

export const dynamic = "force-dynamic";

export default async function WarehouseLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale, warehouseId } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const contextOutcome = await getWarehouseShellContext(session.user.id, warehouseId);
  if (!contextOutcome.ok) {
    const landing = await resolvePostLoginLanding(session.user.id, null);
    if (landing.nextWarehouseId) {
      redirect(`/${locale}/w/${landing.nextWarehouseId}?notice=access_removed`);
    }
    redirect(`/${locale}/onboarding?notice=access_removed`);
  }

  const context = contextOutcome.value;

  return (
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
      }))}
      ownedCustomWarehouseCount={context.ownedCustomWarehouseCount}
    >
      {children}
    </WorkspaceShellClient>
  );
}
