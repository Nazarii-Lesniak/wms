import { getTranslations } from "next-intl/server";
import {
  CatalogListClient,
  listSkuCategories,
  listSkus,
  parseCatalogSearchParams,
} from "@/modules/catalog";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseCatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const resolvedSearchParams = await searchParams;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const parsed = parseCatalogSearchParams(resolvedSearchParams);

  const [categoriesResult, skusResult] = await Promise.all([
    listSkuCategories(session.user.id, warehouseId),
    listSkus(session.user.id, warehouseId, {
      ...parsed.filters,
      limit: 50,
    }),
  ]);

  if (!categoriesResult.ok || !skusResult.ok) {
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
      <CatalogListClient
        locale={locale}
        warehouseId={warehouseId}
        skus={skusResult.value.items}
        categories={categoriesResult.value.items}
        quotaSummary={skusResult.value.quotaSummary}
        capabilities={skusResult.value.capabilities}
        activeFilters={parsed.filters}
        hasNext={skusResult.value.hasNext}
        nextCursor={skusResult.value.nextCursor}
      />
    </>
  );
}
