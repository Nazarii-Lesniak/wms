"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { DataTable, EmptyState, SelectField, StatusBadge } from "@/shared/ui";
import { getAdjustmentStatusBadgeVariant } from "./audit-badges";
import { useAuditPolling } from "./use-audit-polling";

export interface AdjustmentQueueItem {
  readonly id: string;
  readonly binId: string;
  readonly attemptNumber: number;
  readonly status: string;
  readonly countedAt: string | Date;
  readonly resolvedAt: string | Date | null;
  readonly priorBalanceViewedFlag?: boolean;
  readonly sameAuditorRecountBadge?: boolean;
  readonly unmatchedCount?: number;
  readonly hasNonZeroVariance?: boolean;
}

export function isAdjustmentRedactedForRole(activeRole: string): boolean {
  return activeRole === "inventory_auditor";
}

export interface AdjustmentsQueueClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly initialItems: readonly AdjustmentQueueItem[];
  readonly initialStatus?: string;
}

export function AdjustmentsQueueClient({
  warehouseId,
  locale,
  activeRole,
  initialItems,
  initialStatus = "",
}: AdjustmentsQueueClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const redacted = isAdjustmentRedactedForRole(activeRole);

  const handleRefresh = useCallback(() => {
    router.refresh();
  }, [router]);

  useAuditPolling(handleRefresh, true);

  const filteredItems = statusFilter
    ? initialItems.filter((item) => item.status === statusFilter)
    : initialItems;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("audit.adjustments.title")}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${locale}/w/${warehouseId}/audit`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("audit.nav.campaigns")}
          </Link>
          <Link
            href={`/${locale}/w/${warehouseId}/audit/recounts`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("audit.nav.recounts")}
          </Link>
        </div>
      </div>

      <div className="max-w-xs">
        <SelectField
          label={t("audit.common.status")}
          value={statusFilter}
          options={[
            { value: "", label: t("audit.common.all") },
            { value: "pending_review", label: t("audit.adjustments.statuses.pending_review") },
            { value: "approved", label: t("audit.adjustments.statuses.approved") },
            { value: "rejected", label: t("audit.adjustments.statuses.rejected") },
          ]}
          onChange={(event) => {
            const next = event.target.value;
            setStatusFilter(next);
            const params = new URLSearchParams();
            if (next) params.set("status", next);
            const query = params.toString();
            router.push(
              query
                ? `/${locale}/w/${warehouseId}/audit/adjustments?${query}`
                : `/${locale}/w/${warehouseId}/audit/adjustments`,
            );
          }}
        />
      </div>

      <DataTable
        rows={filteredItems}
        getRowKey={(row) => row.id}
        emptyState={
          <EmptyState
            title={t("audit.adjustments.title")}
            description={t("audit.adjustments.emptyDescription")}
          />
        }
        columns={[
          {
            key: "id",
            header: t("audit.adjustments.columnAdjustment"),
            renderCell: (row) => (
              <Link
                href={`/${locale}/w/${warehouseId}/audit/adjustments/${row.id}`}
                className="font-medium text-[var(--color-primary)] underline-offset-2 hover:underline"
              >
                {row.id.slice(0, 8)} (
                {t("audit.common.attemptLabel", { attempt: row.attemptNumber })})
              </Link>
            ),
          },
          {
            key: "status",
            header: t("audit.common.status"),
            renderCell: (row) => (
              <StatusBadge variant={getAdjustmentStatusBadgeVariant(row.status)}>
                {t(`audit.adjustments.statuses.${row.status}`)}
              </StatusBadge>
            ),
          },
          ...(redacted
            ? []
            : [
                {
                  key: "signals",
                  header: t("audit.adjustments.columnSignals"),
                  renderCell: (row: AdjustmentQueueItem) => (
                    <div className="flex flex-wrap gap-1">
                      {row.priorBalanceViewedFlag ? (
                        <StatusBadge variant="warning">
                          {t("audit.adjustments.priorBalanceViewedBadge")}
                        </StatusBadge>
                      ) : null}
                      {row.unmatchedCount && row.unmatchedCount > 0 ? (
                        <StatusBadge variant="info">
                          {t("audit.adjustments.unmatchedCountBadge", {
                            count: row.unmatchedCount,
                          })}
                        </StatusBadge>
                      ) : null}
                    </div>
                  ),
                },
              ]),
          {
            key: "countedAt",
            header: t("audit.adjustments.columnCounted"),
            renderCell: (row) => {
              const parsed =
                row.countedAt instanceof Date ? row.countedAt : new Date(row.countedAt);
              // Fixed UTC format prevents SSR/client hydration mismatch (#418) across server and browser timezones.
              return Number.isNaN(parsed.getTime())
                ? "—"
                : parsed.toISOString().slice(0, 16).replace("T", " ");
            },
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex items-center justify-between gap-2">
              <Link
                href={`/${locale}/w/${warehouseId}/audit/adjustments/${row.id}`}
                className="inline-flex min-h-11 items-center font-medium text-[var(--color-primary)]"
              >
                {row.id.slice(0, 8)} (#{row.attemptNumber})
              </Link>
              <StatusBadge variant={getAdjustmentStatusBadgeVariant(row.status)}>
                {t(`audit.adjustments.statuses.${row.status}`)}
              </StatusBadge>
            </div>
            {!redacted && row.priorBalanceViewedFlag ? (
              <StatusBadge variant="warning">
                {t("audit.adjustments.priorBalanceViewedBadge")}
              </StatusBadge>
            ) : null}
          </div>
        )}
      />
    </div>
  );
}
