"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button, ErrorAlert, StatusBadge, Toast } from "@/shared/ui";
import { cancelCampaignBinCountAction } from "./actions";
import { getCampaignStatusBadgeVariant } from "./audit-badges";
import { resolveAuditError } from "./error-mapping";
import { type BinFreezeHoldItem, FreezeHoldDialog } from "./freeze-hold-dialog";

export function resolveCampaignBinFreezeHolds(
  holdsByBinId: Readonly<Record<string, readonly BinFreezeHoldItem[]>> | undefined,
  binId: string,
): readonly BinFreezeHoldItem[] {
  return holdsByBinId?.[binId] ?? [];
}

export function canCancelCampaignBinRow(row: {
  readonly linkStatus: string;
  readonly discrepancyAdjustmentId: string | null;
}): boolean {
  return row.linkStatus === "active" && !row.discrepancyAdjustmentId;
}

export interface CampaignDetailClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly campaign: {
    readonly id: string;
    readonly displayLabel: string | null;
    readonly status: string;
    readonly totalBinsCount: number;
    readonly completedBinsCount: number;
    readonly cancelledBinsCount: number;
  };
  readonly bins: readonly {
    readonly id: string;
    readonly binId: string;
    readonly linkStatus: string;
    readonly warehouseTaskId: string | null;
    readonly discrepancyAdjustmentId: string | null;
    readonly isSharedLink: boolean;
    readonly hadAllocatedWarning?: boolean;
    readonly hadExpectedWarning?: boolean;
  }[];
  readonly holdsByBinId?: Readonly<Record<string, readonly BinFreezeHoldItem[]>>;
}

export function CampaignDetailClient({
  warehouseId,
  locale,
  activeRole,
  campaign,
  bins,
  holdsByBinId,
}: CampaignDetailClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [freezeDialogBin, setFreezeDialogBin] = useState<{
    readonly binId: string;
    readonly linkStatus: string;
  } | null>(null);

  const canManage = activeRole === "warehouse_manager" || activeRole === "wms_operator";
  const isSupervisor = activeRole === "warehouse_manager";
  const isAuditor = activeRole === "inventory_auditor";

  const handleCancelBin = (campaignBinId: string) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await cancelCampaignBinCountAction(warehouseId, campaign.id, campaignBinId);
      if (!res.ok) {
        setErrorMsg(resolveAuditError(res.error).message);
        return;
      }
      setToastMsg(
        res.value.linkStatus === "detached"
          ? t("audit.campaigns.detachedToast")
          : t("audit.campaigns.cancelledToast"),
      );
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <Link
        href={`/${locale}/w/${warehouseId}/audit`}
        className="text-sm text-[var(--color-primary)] hover:underline"
      >
        ← {t("audit.campaigns.title")}
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold text-[var(--color-ink)]">
          {campaign.displayLabel ?? t("audit.campaigns.redactedTitle")}
        </h1>
        <StatusBadge variant={getCampaignStatusBadgeVariant(campaign.status)}>
          {t(`audit.campaigns.statuses.${campaign.status}`)}
        </StatusBadge>
        <span className="text-sm tabular-nums text-[var(--color-ink-muted)]">
          {campaign.completedBinsCount}/{campaign.totalBinsCount}
        </span>
      </div>

      {errorMsg ? <ErrorAlert variant="error" message={errorMsg} /> : null}
      {toastMsg ? (
        <Toast variant="success" message={toastMsg} onDismiss={() => setToastMsg(null)} />
      ) : null}

      <div className="space-y-2">
        {bins.map((bin) => (
          <div
            key={bin.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4"
          >
            <div className="space-y-1">
              <p className="font-mono text-sm font-medium">{bin.binId.slice(0, 8)}</p>
              <div className="flex flex-wrap gap-1.5">
                <StatusBadge variant="neutral">
                  {t(`audit.campaigns.linkStatuses.${bin.linkStatus}`)}
                </StatusBadge>
                {bin.isSharedLink ? (
                  <StatusBadge variant="info">{t("audit.campaigns.sharedBadge")}</StatusBadge>
                ) : null}
                {!isAuditor && bin.hadAllocatedWarning ? (
                  <StatusBadge variant="warning">
                    {t("audit.campaigns.allocatedWarning")}
                  </StatusBadge>
                ) : null}
                {!isAuditor && bin.hadExpectedWarning ? (
                  <StatusBadge variant="warning">
                    {t("audit.campaigns.expectedWarning")}
                  </StatusBadge>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isSupervisor ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11"
                  onClick={() =>
                    setFreezeDialogBin({ binId: bin.binId, linkStatus: bin.linkStatus })
                  }
                >
                  {t("audit.freezeHolds.manageButton")}
                </Button>
              ) : null}
              {canManage && canCancelCampaignBinRow(bin) ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11"
                  disabled={isPending}
                  onClick={() => handleCancelBin(bin.id)}
                >
                  {bin.isSharedLink
                    ? t("audit.campaigns.detachShared")
                    : t("audit.campaigns.cancelBin")}
                </Button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {freezeDialogBin ? (
        <FreezeHoldDialog
          open={Boolean(freezeDialogBin)}
          onOpenChange={(open) => {
            if (!open) setFreezeDialogBin(null);
          }}
          warehouseId={warehouseId}
          binId={freezeDialogBin.binId}
          binCanonicalAddress={freezeDialogBin.binId.slice(0, 8)}
          holds={resolveCampaignBinFreezeHolds(holdsByBinId, freezeDialogBin.binId)}
        />
      ) : null}
    </div>
  );
}
