import { getTranslations } from "next-intl/server";
import { listPartners, listSkus } from "@/modules/catalog";
import { AsnDirectoryClient, listAsns } from "@/modules/inbound";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseInboundPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [asnsResult, partnersResult, skusResult] = await Promise.all([
    listAsns(session.user.id, warehouseId, { limit: 50 }),
    listPartners(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listSkus(session.user.id, warehouseId, { isActive: true, limit: 100 }),
  ]);

  if (!asnsResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  const partners = partnersResult.ok
    ? partnersResult.value.items
        .filter((p) => p.roleType === "supplier" || p.roleType === "both")
        .map((p) => ({ id: p.id, label: p.name }))
    : [];

  const skus = skusResult.ok
    ? skusResult.value.items.map((s) => ({
        id: s.id,
        label: `${s.skuCode} — ${s.name}`,
        code: s.skuCode,
        barcode: s.barcode,
      }))
    : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <AsnDirectoryClient
        warehouseId={warehouseId}
        locale={locale}
        activeRole={context.activeRole}
        initialItems={asnsResult.value.items}
        initialNextCursor={asnsResult.value.nextCursor}
        partners={partners}
        skus={skus}
      />
    </div>
  );
}
