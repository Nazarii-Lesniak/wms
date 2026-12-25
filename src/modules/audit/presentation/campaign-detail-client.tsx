"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button, ErrorAlert, StatusBadge, Toast } from "@/shared/ui";
import { cancelCampaignBinCountAction } from "./actions";
import { getCampaignStatusBadgeVariant } from "./audit-badges";
import { resolveAuditError } from "./error-mapping";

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
}

export function CampaignDetailClient({
  warehouseId,
  locale,
  activeRole,
  campaign,
  bins,
}: CampaignDetailClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const canManage = activeRole === "warehouse_manager" || activeRole === "wms_operator";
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
          ? "Bin detached from campaign (shared recount preserved)."
          : "Campaign bin count cancelled.",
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
                <StatusBadge variant="neutral">{bin.linkStatus}</StatusBadge>
                {bin.isSharedLink ? <StatusBadge variant="info">Shared</StatusBadge> : null}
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
        ))}
      </div>
    </div>
  );
}
