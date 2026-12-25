"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  SelectField,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import { getCampaignStatusBadgeVariant } from "./audit-badges";
import { LaunchCampaignDialog } from "./launch-campaign-dialog";
import { useAuditPolling } from "./use-audit-polling";

export interface CampaignDirectoryItem {
  readonly id: string;
  readonly displayLabel: string | null;
  readonly selectionMode: string;
  readonly isSkuScoped: boolean;
  readonly status: string;
  readonly totalBinsCount: number;
  readonly completedBinsCount: number;
  readonly cancelledBinsCount: number;
  readonly createdAt: string | Date;
}

export function canLaunchCampaignForRole(activeRole: string): boolean {
  return activeRole === "warehouse_manager" || activeRole === "wms_operator";
}

export function parseCampaignsSearchParams(
  raw: {
    readonly status?: string;
    readonly skuId?: string;
    readonly search?: string;
    readonly after?: string;
  },
  activeRole: string,
) {
  return {
    status: raw.status || undefined,
    skuId: activeRole === "inventory_auditor" ? undefined : raw.skuId || undefined,
    search: raw.search || undefined,
    after: raw.after || undefined,
  };
}

export interface CampaignsDirectoryClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly initialItems: readonly CampaignDirectoryItem[];
  readonly initialStatus?: string;
  readonly initialSearch?: string;
  readonly storageBins: readonly { readonly id: string; readonly label: string }[];
  readonly storageZones: readonly { readonly id: string; readonly label: string }[];
  readonly skus: readonly { readonly id: string; readonly label: string }[];
}

export function CampaignsDirectoryClient({
  warehouseId,
  locale,
  activeRole,
  initialItems,
  initialStatus = "",
  initialSearch = "",
  storageBins,
  storageZones,
  skus,
}: CampaignsDirectoryClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const canLaunch = canLaunchCampaignForRole(activeRole);
  const handleRefresh = useCallback(() => {
    router.refresh();
  }, [router]);
  useAuditPolling(handleRefresh, true);

  const applyFilters = (nextStatus: string, nextSearch: string) => {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    if (nextSearch.trim()) params.set("search", nextSearch.trim());
    const qs = params.toString();
    router.push(
      qs ? `/${locale}/w/${warehouseId}/audit?${qs}` : `/${locale}/w/${warehouseId}/audit`,
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-[var(--color-ink)]">
          {t("audit.campaigns.title")}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${locale}/w/${warehouseId}/audit/recounts`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("audit.nav.recounts")}
          </Link>
          <Link
            href={`/${locale}/w/${warehouseId}/audit/adjustments`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("audit.nav.adjustments")}
          </Link>
          {canLaunch ? (
            <Button
              type="button"
              variant="primary"
              className="min-h-11"
              onClick={() => setLaunchOpen(true)}
            >
              {t("audit.campaigns.launchButton")}
            </Button>
          ) : null}
        </div>
      </div>

      {toastMsg ? (
        <Toast variant="success" message={toastMsg} onDismiss={() => setToastMsg(null)} />
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        <TextField
          label={t("audit.common.search")}
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onBlur={() => applyFilters(statusFilter, searchQuery)}
        />
        <SelectField
          label={t("audit.common.status")}
          value={statusFilter}
          options={[
            { value: "", label: t("audit.common.all") },
            { value: "in_progress", label: t("audit.campaigns.statuses.in_progress") },
            { value: "completed", label: t("audit.campaigns.statuses.completed") },
            { value: "cancelled", label: t("audit.campaigns.statuses.cancelled") },
          ]}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            applyFilters(event.target.value, searchQuery);
          }}
        />
      </div>

      <DataTable
        rows={initialItems}
        getRowKey={(row) => row.id}
        emptyState={
          <EmptyState
            title={t("audit.campaigns.title")}
            description={t("audit.campaigns.emptyDescription")}
          />
        }
        columns={[
          {
            key: "title",
            header: t("audit.campaigns.columnCampaign"),
            renderCell: (row) => (
              <Link
                href={`/${locale}/w/${warehouseId}/audit/campaigns/${row.id}`}
                className="font-medium text-[var(--color-primary)] hover:underline"
              >
                {row.displayLabel ?? t("audit.campaigns.redactedTitle")}
              </Link>
            ),
          },
          {
            key: "status",
            header: t("audit.common.status"),
            renderCell: (row) => (
              <StatusBadge variant={getCampaignStatusBadgeVariant(row.status)}>
                {t(`audit.campaigns.statuses.${row.status}`)}
              </StatusBadge>
            ),
          },
          {
            key: "progress",
            header: t("audit.campaigns.columnProgress"),
            align: "right",
            renderCell: (row) => (
              <span className="tabular-nums">
                {row.completedBinsCount}/{row.totalBinsCount}
                {row.cancelledBinsCount > 0
                  ? ` ${t("audit.campaigns.cancelledCount", { count: row.cancelledBinsCount })}`
                  : ""}
              </span>
            ),
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex items-center justify-between gap-2">
              <Link
                href={`/${locale}/w/${warehouseId}/audit/campaigns/${row.id}`}
                className="inline-flex min-h-11 items-center font-medium text-[var(--color-primary)]"
              >
                {row.displayLabel ?? t("audit.campaigns.redactedTitle")}
              </Link>
              <StatusBadge variant={getCampaignStatusBadgeVariant(row.status)}>
                {t(`audit.campaigns.statuses.${row.status}`)}
              </StatusBadge>
            </div>
            <p className="text-xs tabular-nums text-[var(--color-ink-muted)]">
              {row.completedBinsCount}/{row.totalBinsCount}
              {row.cancelledBinsCount > 0
                ? ` ${t("audit.campaigns.cancelledCount", { count: row.cancelledBinsCount })}`
                : ""}
            </p>
          </div>
        )}
      />

      <LaunchCampaignDialog
        open={launchOpen}
        onOpenChange={setLaunchOpen}
        warehouseId={warehouseId}
        storageBins={storageBins}
        storageZones={storageZones}
        skus={skus}
        onLaunched={(msg) => setToastMsg(msg)}
      />
    </div>
  );
}
