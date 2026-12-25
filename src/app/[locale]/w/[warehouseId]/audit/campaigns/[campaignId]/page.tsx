import { getTranslations } from "next-intl/server";
import { CampaignDetailClient, getCycleCountCampaign } from "@/modules/audit";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function AuditCampaignDetailPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; campaignId: string }>;
}) {
  const { locale: rawLocale, warehouseId, campaignId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const detailResult = await getCycleCountCampaign({
    warehouseId,
    callerUserId: session.user.id,
    campaignId,
  });

  if (!detailResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <CampaignDetailClient
        warehouseId={warehouseId}
        locale={locale}
        activeRole={context.activeRole}
        campaign={detailResult.value.campaign as never}
        bins={detailResult.value.bins as never}
      />
    </>
  );
}
