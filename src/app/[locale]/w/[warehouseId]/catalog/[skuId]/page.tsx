import { getTranslations } from "next-intl/server";
import { getSkuDetail, listSkuCategories, SkuDetailClient } from "@/modules/catalog";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseSkuDetailPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; skuId: string }>;
}) {
  const { locale: rawLocale, warehouseId, skuId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [detailResult, categoriesResult] = await Promise.all([
    getSkuDetail(session.user.id, warehouseId, skuId),
    listSkuCategories(session.user.id, warehouseId),
  ]);

  if (!detailResult.ok || !categoriesResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("catalog.errors.resourceNotFound")} />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <SkuDetailClient
        locale={locale}
        warehouseId={warehouseId}
        detail={detailResult.value}
        categories={categoriesResult.value.items}
      />
    </>
  );
}
