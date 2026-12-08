import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth";
import { getWarehouseShellContext, WarehouseSettingsClient } from "@/modules/warehouses";

export const dynamic = "force-dynamic";

export default async function WarehouseSettingsPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale, warehouseId } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const contextOutcome = await getWarehouseShellContext(session.user.id, warehouseId);
  if (!contextOutcome.ok) {
    redirect(`/${locale}/onboarding`);
  }

  const context = contextOutcome.value;

  return (
    <WarehouseSettingsClient
      locale={locale}
      warehouseId={context.warehouse.id}
      initialName={context.warehouse.name}
      initialAddress={context.warehouse.address ?? ""}
      initialTimezone={context.warehouse.timezone}
      isOwner={context.isOwner}
      activeRole={context.activeRole}
    />
  );
}
