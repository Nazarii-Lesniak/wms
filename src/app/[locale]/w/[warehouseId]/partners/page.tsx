import { getTranslations } from "next-intl/server";
import { listPartners, PartnersClient, parsePartnersSearchParams } from "@/modules/catalog";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehousePartnersPage({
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

  const parsed = parsePartnersSearchParams(resolvedSearchParams);
  const partnersResult = await listPartners(session.user.id, warehouseId, {
    ...parsed.filters,
    limit: 50,
  });

  if (!partnersResult.ok) {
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
      <PartnersClient
        locale={locale}
        warehouseId={warehouseId}
        partners={partnersResult.value.items}
        capabilities={partnersResult.value.capabilities}
        activeFilters={parsed.filters}
        hasNext={partnersResult.value.hasNext}
        nextCursor={partnersResult.value.nextCursor}
      />
    </>
  );
}
