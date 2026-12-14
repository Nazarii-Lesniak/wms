import { getTranslations } from "next-intl/server";
import {
  LedgerListClient,
  listStockLedgerEntries,
  parseLedgerSearchParams,
} from "@/modules/inventory";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseInventoryLedgerPage({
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

  const filters = parseLedgerSearchParams(resolvedSearchParams);
  const ledgerResult = await listStockLedgerEntries(session.user.id, warehouseId, {
    ...filters,
    limit: 50,
  });

  if (!ledgerResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("inventory.errors.resourceNotFound")} />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <LedgerListClient
        locale={locale}
        warehouseId={warehouseId}
        entries={ledgerResult.value.items}
        boundaryTotals={ledgerResult.value.boundaryTotals}
        activeFilters={filters}
        hasNext={ledgerResult.value.hasNext}
        nextCursor={ledgerResult.value.nextCursor}
        hasPrev={ledgerResult.value.hasPrev}
        prevCursor={ledgerResult.value.prevCursor}
      />
    </>
  );
}
