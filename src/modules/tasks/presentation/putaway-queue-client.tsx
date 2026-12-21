"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { LabelPrintDialog } from "@/shared/labels";
import { useIdleVisibilityGate } from "@/shared/polling";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorAlert,
  FilterBar,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import type { WarehouseTaskDirectoryItem } from "../infrastructure";
import { claimPutawayTaskAction } from "./actions";
import { ReclaimTaskDialog } from "./reclaim-task-dialog";

export interface PutawayQueueClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly currentUserId?: string;
  readonly assignees?: readonly { readonly id: string; readonly label: string }[];
  readonly initialItems: readonly WarehouseTaskDirectoryItem[];
  readonly storageBins: readonly { readonly id: string; readonly label: string }[];
}

export function PutawayQueueClient({
  warehouseId,
  locale,
  activeRole,
  currentUserId,
  assignees,
  initialItems,
}: PutawayQueueClientProps) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const { isPollingActive, refetchInterval } = useIdleVisibilityGate();

  const [items, setItems] = useState<readonly WarehouseTaskDirectoryItem[]>(initialItems);
  const [statusFilter, setStatusFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [reclaimTarget, setReclaimTarget] = useState<WarehouseTaskDirectoryItem | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const canClaim = activeRole === "picker";
  const canReclaim = activeRole === "warehouse_manager";
  const canPrintLabels = ["receiver", "wms_operator", "picker"].includes(activeRole);
  const isUnfiltered = !statusFilter && !assigneeFilter && !search.trim();

  const assigneeOptions =
    assignees ??
    Array.from(
      new Map(
        initialItems
          .filter((item) => item.assignedToUserId)
          .map((item) => [
            item.assignedToUserId as string,
            {
              id: item.assignedToUserId as string,
              label: item.assignedToDisplayName ?? (item.assignedToUserId as string),
            },
          ]),
      ).values(),
    );

  useEffect(() => {
    if (isUnfiltered) {
      setItems(initialItems);
    }
  }, [initialItems, isUnfiltered]);

  const { data: polledPage, refetch } = useQuery({
    queryKey: ["tasks-queue", warehouseId, statusFilter, assigneeFilter, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (assigneeFilter) params.set("assignedToUserId", assigneeFilter);
      if (search.trim()) params.set("search", search.trim());
      const response = await fetch(`/api/w/${warehouseId}/tasks?${params.toString()}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("Failed to fetch tasks.");
      }
      return (await response.json()) as { items?: WarehouseTaskDirectoryItem[] };
    },
    initialData: isUnfiltered ? { items: [...initialItems] } : undefined,
    refetchOnMount: false,
    refetchInterval,
  });

  useEffect(() => {
    if (polledPage?.items) {
      setItems(polledPage.items);
    }
  }, [polledPage]);

  function mapErrorMessage(errorCode?: string): string {
    if (
      errorCode &&
      [
        "UNAUTHORIZED",
        "FORBIDDEN",
        "NOT_FOUND",
        "CONFLICT",
        "TASK_ALREADY_CLAIMED",
        "LOCATION_FROZEN",
        "RATE_LIMITED",
        "VALIDATION_ERROR",
      ].includes(errorCode)
    ) {
      return t(`errors.${errorCode}` as "errors.GENERIC");
    }
    return t("errors.GENERIC");
  }

  async function handleClaim(taskId: string) {
    setErrorMessage(null);
    setPendingTaskId(taskId);
    try {
      const result = await claimPutawayTaskAction(warehouseId, taskId);
      if (!result.ok) {
        setErrorMessage(mapErrorMessage(result.errorCode));
        return;
      }
      setToastMessage(t("claim"));
      router.push(`/${locale}/w/${warehouseId}/tasks/${taskId}`);
      router.refresh();
    } finally {
      setPendingTaskId(null);
    }
  }

  function renderRowActions(row: WarehouseTaskDirectoryItem) {
    return (
      <div className="flex flex-wrap gap-2">
        {row.status === "open" && canClaim ? (
          <Button
            type="button"
            disabled={pendingTaskId === row.id}
            onClick={() => handleClaim(row.id)}
          >
            {t("claim")}
          </Button>
        ) : null}
        {row.status === "in_progress" &&
        canClaim &&
        (!currentUserId || row.assignedToUserId === currentUserId) ? (
          <Link
            href={`/${locale}/w/${warehouseId}/tasks/${row.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("openTask")}
          </Link>
        ) : null}
        {row.status === "in_progress" && canReclaim ? (
          <Button type="button" variant="danger" onClick={() => setReclaimTarget(row)}>
            {t("reclaim")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--color-ink)]">{t("title")}</h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("subtitle")}</p>
        </div>
        {canPrintLabels ? (
          <Button type="button" variant="secondary" onClick={() => setLabelsOpen(true)}>
            {t("printLabels")}
          </Button>
        ) : null}
      </div>

      {!isPollingActive ? <ErrorAlert variant="info" message={t("pollingPaused")} /> : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <FilterBar
        searchValue={search}
        searchPlaceholder={t("searchPlaceholder")}
        searchAriaLabel={t("searchPlaceholder")}
        onSearchChange={setSearch}
        activeFilterCount={[statusFilter, assigneeFilter].filter(Boolean).length}
        filters={
          <>
            <SelectField
              label={t("columns.status")}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              options={[
                { value: "", label: t("allStatuses") },
                { value: "open", label: t("statuses.open") },
                { value: "in_progress", label: t("statuses.in_progress") },
                { value: "completed", label: t("statuses.completed") },
                { value: "cancelled", label: t("statuses.cancelled") },
              ]}
            />
            <SelectField
              label={t("columns.assignee")}
              value={assigneeFilter}
              onChange={(event) => setAssigneeFilter(event.target.value)}
              options={[
                { value: "", label: t("allAssignees") },
                ...assigneeOptions.map((assignee) => ({
                  value: assignee.id,
                  label: assignee.label,
                })),
              ]}
            />
          </>
        }
        filtersLabel={t("filters")}
        onReset={() => {
          setStatusFilter("");
          setAssigneeFilter("");
          setSearch("");
        }}
        resetLabel={t("resetFilters")}
      />

      <DataTable
        rows={items}
        getRowKey={(row) => row.id}
        emptyState={<EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />}
        columns={[
          {
            key: "sku",
            header: t("columns.sku"),
            renderCell: (row) => `${row.skuCode} — ${row.skuName}`,
          },
          { key: "source", header: t("columns.source"), renderCell: (row) => row.sourceBinAddress },
          {
            key: "target",
            header: t("columns.target"),
            renderCell: (row) => row.targetBinAddress ?? t("unassignedTarget"),
          },
          {
            key: "qty",
            header: t("columns.quantity"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.quantity}</span>,
          },
          {
            key: "status",
            header: t("columns.status"),
            renderCell: (row) => (
              <StatusBadge variant={row.status === "completed" ? "success" : "info"}>
                {t(`statuses.${row.status}`)}
              </StatusBadge>
            ),
          },
          {
            key: "assignee",
            header: t("columns.assignee"),
            renderCell: (row) => row.assignedToDisplayName ?? "—",
          },
          {
            key: "actions",
            header: t("columns.actions"),
            renderCell: (row) => renderRowActions(row),
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{row.skuCode}</span>
              <StatusBadge variant={row.status === "completed" ? "success" : "info"}>
                {t(`statuses.${row.status}`)}
              </StatusBadge>
            </div>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {row.sourceBinAddress} → {row.targetBinAddress ?? t("unassignedTarget")} (
              {row.quantity})
            </p>
            {renderRowActions(row)}
          </div>
        )}
      />

      <ReclaimTaskDialog
        open={reclaimTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReclaimTarget(null);
        }}
        warehouseId={warehouseId}
        taskId={reclaimTarget?.id ?? null}
        assignedToName={reclaimTarget?.assignedToDisplayName ?? null}
        cartQuantity={reclaimTarget?.pickedUpAt ? reclaimTarget.quantity : 0}
        onReclaimed={() => {
          router.refresh();
          void refetch();
        }}
      />

      {canPrintLabels ? (
        <LabelPrintDialog
          open={labelsOpen}
          onOpenChange={setLabelsOpen}
          warehouseId={warehouseId}
          items={items.slice(0, 20).map((item) => ({
            kind: "sku",
            code: item.skuCode,
            title: item.skuName,
            barcode: null,
            batchCode: item.batchNumber,
            expiryDate: null,
            copies: 1,
          }))}
        />
      ) : null}

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
