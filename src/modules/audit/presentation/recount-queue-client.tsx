"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useState, useTransition } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorAlert,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import { claimBlindRecountTaskAction } from "./actions";
import { getRecountStatusBadgeVariant } from "./audit-badges";
import { resolveAuditError } from "./error-mapping";
import { ReclaimRecountDialog } from "./reclaim-recount-dialog";
import { useAuditPolling } from "./use-audit-polling";

export interface RecountQueueItem {
  readonly id: string;
  readonly sourceBinId: string;
  readonly status: string;
  readonly sourceOrigin: string;
  readonly attemptNumber?: number;
  readonly assignedToUserId: string | null;
  readonly createdAt: string | Date;
}

export function canClaimRecountForRole(activeRole: string): boolean {
  return activeRole === "inventory_auditor";
}

export function canReclaimRecountForRole(activeRole: string): boolean {
  return activeRole === "warehouse_manager";
}

export interface RecountQueueClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly currentUserId: string;
  readonly initialItems: readonly RecountQueueItem[];
  readonly initialStatus?: string;
}

export function RecountQueueClient({
  warehouseId,
  locale,
  activeRole,
  currentUserId,
  initialItems,
  initialStatus = "",
}: RecountQueueClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [reclaimTask, setReclaimTask] = useState<RecountQueueItem | null>(null);

  const canClaim = canClaimRecountForRole(activeRole);
  const canReclaim = canReclaimRecountForRole(activeRole);

  const handleRefresh = useCallback(() => {
    router.refresh();
  }, [router]);
  useAuditPolling(handleRefresh, true);

  const filteredItems = statusFilter
    ? initialItems.filter((item) => item.status === statusFilter)
    : initialItems;

  const handleClaim = (taskId: string) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await claimBlindRecountTaskAction(warehouseId, taskId);
      if (!res.ok) {
        setErrorMsg(resolveAuditError(res.error).message);
        return;
      }
      router.push(
        `/${locale}/w/${warehouseId}/audit/recounts/${taskId}?claimToken=${encodeURIComponent(res.value.claimToken)}`,
      );
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-[var(--color-ink)]">
          {t("audit.recounts.title")}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${locale}/w/${warehouseId}/audit`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("audit.nav.campaigns")}
          </Link>
          <Link
            href={`/${locale}/w/${warehouseId}/audit/adjustments`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("audit.nav.adjustments")}
          </Link>
        </div>
      </div>

      {errorMsg ? <ErrorAlert variant="error" message={errorMsg} /> : null}
      {toastMsg ? (
        <Toast variant="success" message={toastMsg} onDismiss={() => setToastMsg(null)} />
      ) : null}

      <div className="max-w-xs">
        <SelectField
          label={t("audit.common.status")}
          value={statusFilter}
          options={[
            { value: "", label: t("audit.common.all") },
            { value: "open", label: t("audit.recounts.statuses.open") },
            { value: "in_progress", label: t("audit.recounts.statuses.in_progress") },
            { value: "completed", label: t("audit.recounts.statuses.completed") },
          ]}
          onChange={(event) => setStatusFilter(event.target.value)}
        />
      </div>

      <DataTable
        rows={filteredItems}
        getRowKey={(row) => row.id}
        emptyState={
          <EmptyState
            title={t("audit.recounts.title")}
            description={t("audit.recounts.emptyDescription")}
          />
        }
        columns={[
          {
            key: "id",
            header: t("audit.recounts.columnTask"),
            renderCell: (row) => (
              <span className="font-mono text-sm">
                {row.id.slice(0, 8)} (
                {t("audit.common.attemptLabel", { attempt: row.attemptNumber ?? 1 })})
              </span>
            ),
          },
          {
            key: "status",
            header: t("audit.common.status"),
            renderCell: (row) => (
              <StatusBadge variant={getRecountStatusBadgeVariant(row.status)}>
                {t(`audit.recounts.statuses.${row.status}`)}
              </StatusBadge>
            ),
          },
          {
            key: "actions",
            header: t("audit.common.actions"),
            align: "right",
            renderCell: (row) => (
              <div className="flex justify-end gap-2">
                {canClaim && row.status === "open" ? (
                  <Button
                    type="button"
                    variant="primary"
                    className="min-h-11"
                    disabled={isPending}
                    onClick={() => handleClaim(row.id)}
                  >
                    {t("audit.recounts.claimButton")}
                  </Button>
                ) : null}
                {canClaim &&
                row.status === "in_progress" &&
                row.assignedToUserId === currentUserId ? (
                  <Link
                    href={`/${locale}/w/${warehouseId}/audit/recounts/${row.id}`}
                    className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-primary)] px-3 py-2 text-sm font-medium text-white"
                  >
                    {t("audit.recounts.resumeButton")}
                  </Link>
                ) : null}
                {canReclaim && row.status === "in_progress" ? (
                  <Button
                    type="button"
                    variant="danger"
                    className="min-h-11"
                    onClick={() => setReclaimTask(row)}
                  >
                    {t("audit.recounts.reclaimButton")}
                  </Button>
                ) : null}
              </div>
            ),
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-medium">
                {row.id.slice(0, 8)} (#{row.attemptNumber ?? 1})
              </span>
              <StatusBadge variant={getRecountStatusBadgeVariant(row.status)}>
                {t(`audit.recounts.statuses.${row.status}`)}
              </StatusBadge>
            </div>
            <div className="flex flex-wrap gap-2">
              {canClaim && row.status === "open" ? (
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-11 w-full"
                  disabled={isPending}
                  onClick={() => handleClaim(row.id)}
                >
                  {t("audit.recounts.claimButton")}
                </Button>
              ) : null}
              {canClaim &&
              row.status === "in_progress" &&
              row.assignedToUserId === currentUserId ? (
                <Link
                  href={`/${locale}/w/${warehouseId}/audit/recounts/${row.id}`}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary)] px-3 py-2 text-sm font-medium text-white"
                >
                  {t("audit.recounts.resumeButton")}
                </Link>
              ) : null}
              {canReclaim && row.status === "in_progress" ? (
                <Button
                  type="button"
                  variant="danger"
                  className="min-h-11 w-full"
                  onClick={() => setReclaimTask(row)}
                >
                  {t("audit.recounts.reclaimButton")}
                </Button>
              ) : null}
            </div>
          </div>
        )}
      />

      {reclaimTask ? (
        <ReclaimRecountDialog
          open={Boolean(reclaimTask)}
          onOpenChange={(open) => {
            if (!open) setReclaimTask(null);
          }}
          warehouseId={warehouseId}
          taskId={reclaimTask.id}
          binCanonicalAddress={reclaimTask.sourceBinId.slice(0, 8)}
          onSuccess={() => setToastMsg(t("audit.recounts.reclaimedToast"))}
        />
      ) : null}
    </div>
  );
}
