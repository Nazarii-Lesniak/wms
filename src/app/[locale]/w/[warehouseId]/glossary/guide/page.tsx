import type { Metadata } from "next";
import { GuideClient, RoleClampedSync } from "@/modules/warehouses";
import { PRIVATE_ROBOTS } from "@/shared/seo/metadata";
import { requireWorkspacePageContext } from "../../workspace-guard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: PRIVATE_ROBOTS };

export default async function WarehouseSystemGuidePage({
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
      <GuideClient
        locale={locale}
        warehouseId={context.warehouse.id}
        activeRole={context.activeRole}
      />
    </>
  );
}
