import { getTranslations } from "next-intl/server";
import { DiscrepancyReviewClient, getAsnDetail } from "@/modules/inbound";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseAsnDiscrepancyPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; asnId: string }>;
}) {
  const { locale: rawLocale, warehouseId, asnId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const asnResult = await getAsnDetail(session.user.id, warehouseId, asnId);
  if (!asnResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <DiscrepancyReviewClient warehouseId={warehouseId} locale={locale} asn={asnResult.value} />
    </div>
  );
}
