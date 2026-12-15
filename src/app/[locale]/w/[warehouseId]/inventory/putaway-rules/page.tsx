import { getTranslations } from "next-intl/server";
import { listSkuCategories, listSkus } from "@/modules/catalog";
import {
  listPutawayRules,
  PutawayRulesClient,
  parsePutawayRulesSearchParams,
} from "@/modules/inventory";
import { listBins, listZones } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehousePutawayRulesPage({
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

  const filters = parsePutawayRulesSearchParams(resolvedSearchParams);

  const [rulesResult, binsResult, zonesResult, skusResult, categoriesResult] = await Promise.all([
    listPutawayRules(session.user.id, warehouseId, { ...filters, limit: 50 }),
    listBins(session.user.id, warehouseId, { storageMode: "static", isActive: true, limit: 100 }),
    listZones(session.user.id, warehouseId, { zoneType: "storage", limit: 100 }),
    listSkus(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listSkuCategories(session.user.id, warehouseId),
  ]);

  if (!rulesResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("inventory.errors.resourceNotFound")} />
      </div>
    );
  }

  const staticBins = binsResult.ok
    ? binsResult.value.items.map((b) => ({ id: b.id, label: b.canonicalAddress }))
    : [];
  const storageZones = zonesResult.ok
    ? zonesResult.value.items.map((z) => ({ id: z.id, label: `${z.code} — ${z.displayName}` }))
    : [];
  const skus = skusResult.ok
    ? skusResult.value.items.map((s) => ({ id: s.id, label: `${s.skuCode} — ${s.name}` }))
    : [];
  const categories = categoriesResult.ok
    ? categoriesResult.value.items
        .filter((c) => c.isActive)
        .map((c) => ({ id: c.id, label: c.name }))
    : [];

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <PutawayRulesClient
        locale={locale}
        warehouseId={warehouseId}
        rules={rulesResult.value.items}
        canManageRules={context.activeRole === "system_administrator"}
        staticBins={staticBins}
        skus={skus}
        categories={categories}
        storageZones={storageZones}
        activeFilters={filters}
        hasNext={rulesResult.value.hasNext}
        nextCursor={rulesResult.value.nextCursor}
        hasPrev={rulesResult.value.hasPrev}
        prevCursor={rulesResult.value.prevCursor}
      />
    </>
  );
}
