import { getTranslations } from "next-intl/server";
import {
  type BinFreezeHoldItem,
  CampaignDetailClient,
  getCycleCountCampaign,
  listBinFreezeHolds,
} from "@/modules/audit";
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

  const holdsByBinId: Record<string, readonly BinFreezeHoldItem[]> = {};
  if (context.activeRole === "warehouse_manager") {
    const uniqueBinIds = Array.from(
      new Set(
        (detailResult.value.bins as readonly { readonly binId: string }[]).map((bin) => bin.binId),
      ),
    );
    const holdEntries = await Promise.all(
      uniqueBinIds.map(async (binId) => {
        const holdsResult = await listBinFreezeHolds({
          warehouseId,
          callerUserId: session.user.id,
          binId,
        });
        const items: readonly BinFreezeHoldItem[] = holdsResult.ok
          ? (holdsResult.value as readonly Record<string, unknown>[]).map((hold) => ({
              id: String(hold.id ?? ""),
              holdOrigin: String(hold.holdOrigin ?? ""),
              reasonCode: String(hold.reasonCode ?? ""),
              isActive: Boolean(hold.isActive),
            }))
          : [];
        return [binId, items] as const;
      }),
    );
    for (const [binId, items] of holdEntries) {
      holdsByBinId[binId] = items;
    }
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
        holdsByBinId={holdsByBinId}
      />
    </>
  );
}
