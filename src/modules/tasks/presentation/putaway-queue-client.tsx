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
  CheckboxField,
  DataTable,
  EmptyState,
  ErrorAlert,
  FilterBar,
  FormDialog,
  SelectField,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import type { WarehouseTaskDirectoryItem } from "../application/ports";
import {
  claimOutboundTaskAction,
  claimPutawayTaskAction,
  reassignCartPutbackTaskAction,
} from "./actions";
import { ReclaimTaskDialog } from "./reclaim-task-dialog";

export interface PutawayQueueClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly currentUserId?: string;
  readonly assignees?: readonly { readonly id: string; readonly label: string }[];
  readonly initialItems: readonly WarehouseTaskDirectoryItem[];
  readonly initialHasNext?: boolean;
  readonly initialNextCursor?: string | null;
  readonly storageBins: readonly { readonly id: string; readonly label: string }[];
}

export function PutawayQueueClient({
  warehouseId,
  locale,
  activeRole,
  currentUserId,
  assignees,
  initialItems,
  initialHasNext = false,
  initialNextCursor = null,
}: PutawayQueueClientProps) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const { isPollingActive, refetchInterval } = useIdleVisibilityGate();

  const [items, setItems] = useState<readonly WarehouseTaskDirectoryItem[]>(initialItems);
  const [statusFilter, setStatusFilter] = useState("");
  const [taskTypeFilter, setTaskTypeFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [vipOnly, setVipOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [cursorHistory, setCursorHistory] = useState<readonly (string | null)[]>([]);
  const [hasNext, setHasNext] = useState(initialHasNext);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [reclaimTarget, setReclaimTarget] = useState<WarehouseTaskDirectoryItem | null>(null);
  const [reassignTarget, setReassignTarget] = useState<WarehouseTaskDirectoryItem | null>(null);
  const [reassignWorkerId, setReassignWorkerId] = useState("");
  const [reassignConfirmed, setReassignConfirmed] = useState(false);
  const [reassignPending, setReassignPending] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const canClaim = activeRole === "picker";
  const canReclaim = activeRole === "warehouse_manager";
  const canPrintLabels = ["receiver", "wms_operator", "picker"].includes(activeRole);
  const isUnfiltered =
    !statusFilter && !taskTypeFilter && !assigneeFilter && !vipOnly && !search.trim() && !cursor;
  const hasActiveTaskForCurrentUser = Boolean(
    currentUserId &&
      items.some(
        (item) =>
          (item.status === "in_progress" || item.status === "bound_pending") &&
          item.assignedToUserId === currentUserId,
      ),
  );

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
    queryKey: [
      "tasks-queue",
      warehouseId,
      statusFilter,
      taskTypeFilter,
      assigneeFilter,
      vipOnly,
      search,
      cursor,
    ],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (taskTypeFilter) params.set("taskType", taskTypeFilter);
      if (assigneeFilter) params.set("assignedToUserId", assigneeFilter);
      if (vipOnly) params.set("isVip", "true");
      if (search.trim()) params.set("search", search.trim());
      if (cursor) params.set("after", cursor);
      const response = await fetch(`/api/w/${warehouseId}/tasks?${params.toString()}`, {
        cache: "no-store",
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error("Failed to fetch tasks.");
      }
      return (await response.json()) as {
        items?: WarehouseTaskDirectoryItem[];
        has_next?: boolean;
        next_cursor?: string | null;
      };
    },
    initialData: isUnfiltered
      ? {
          items: [...initialItems],
          has_next: initialHasNext,
          next_cursor: initialNextCursor,
        }
      : undefined,
    refetchOnMount: false,
    refetchInterval,
  });

  useEffect(() => {
    if (polledPage?.items) {
      setItems(polledPage.items);
      setHasNext(Boolean(polledPage.has_next));
      setNextCursor(polledPage.next_cursor ?? null);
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

  function resolveTaskHref(row: WarehouseTaskDirectoryItem): string {
    if (row.taskType === "pick" && row.outboundOrderId) {
      return `/${locale}/w/${warehouseId}/outbound/${row.outboundOrderId}/pick`;
    }
    if (row.taskType === "putback") {
      return `/${locale}/w/${warehouseId}/tasks/${row.id}/putback`;
    }
    return `/${locale}/w/${warehouseId}/tasks/${row.id}`;
  }

  async function handleClaim(row: WarehouseTaskDirectoryItem) {
    setErrorMessage(null);
    setPendingTaskId(row.id);
    try {
      const result =
        row.taskType === "pick" || row.taskType === "putback"
          ? await claimOutboundTaskAction(warehouseId, row.id)
          : await claimPutawayTaskAction(warehouseId, row.id);
      if (!result.ok) {
        setErrorMessage(mapErrorMessage(result.errorCode));
        return;
      }
      setToastMessage(t("claim"));
      router.push(resolveTaskHref(row));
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
            disabled={pendingTaskId === row.id || hasActiveTaskForCurrentUser}
            onClick={() => handleClaim(row)}
          >
            {t("claim")}
          </Button>
        ) : null}
        {row.status === "in_progress" &&
        canClaim &&
        (!currentUserId || row.assignedToUserId === currentUserId) ? (
          <Link
            href={resolveTaskHref(row)}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("openTask")}
          </Link>
        ) : null}
        {row.status === "in_progress" &&
        canReclaim &&
        (row.taskType === "putaway" || row.taskType === "pick") ? (
          <Button type="button" variant="danger" onClick={() => setReclaimTarget(row)}>
            {t("reclaim")}
          </Button>
        ) : null}
        {(row.status === "in_progress" || row.status === "bound_pending") &&
        canReclaim &&
        row.taskType === "putback" &&
        row.sourceOrigin === "outbound_cancel_cart" ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setReassignTarget(row);
              setReassignWorkerId(assigneeOptions[0]?.id ?? "");
              setReassignConfirmed(false);
            }}
          >
            {t("reassign")}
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
      {hasActiveTaskForCurrentUser ? (
        <div data-testid="single-active-task-warning">
          <ErrorAlert variant="warning" message={t("errors.CONFLICT")} />
        </div>
      ) : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <FilterBar
        searchValue={search}
        searchPlaceholder={t("searchPlaceholder")}
        searchAriaLabel={t("searchPlaceholder")}
        onSearchChange={(value) => {
          setSearch(value);
          setCursor(null);
          setCursorHistory([]);
        }}
        activeFilterCount={
          [statusFilter, taskTypeFilter, assigneeFilter].filter(Boolean).length + (vipOnly ? 1 : 0)
        }
        filters={
          <>
            <SelectField
              label={t("columns.status")}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setCursor(null);
                setCursorHistory([]);
              }}
              options={[
                { value: "", label: t("allStatuses") },
                { value: "open", label: t("statuses.open") },
                { value: "in_progress", label: t("statuses.in_progress") },
                { value: "bound_pending", label: t("statuses.bound_pending") },
                { value: "completed", label: t("statuses.completed") },
                { value: "cancelled", label: t("statuses.cancelled") },
              ]}
            />
            <SelectField
              label={t("taskTypes.label")}
              value={taskTypeFilter}
              onChange={(event) => {
                setTaskTypeFilter(event.target.value);
                setCursor(null);
                setCursorHistory([]);
              }}
              options={[
                { value: "", label: t("taskTypes.all") },
                { value: "putaway", label: t("taskTypes.putaway") },
                { value: "pick", label: t("taskTypes.pick") },
                { value: "putback", label: t("taskTypes.putback") },
                { value: "blind_recount", label: t("taskTypes.blind_recount") },
              ]}
            />
            <SelectField
              label={t("columns.assignee")}
              value={assigneeFilter}
              onChange={(event) => {
                setAssigneeFilter(event.target.value);
                setCursor(null);
                setCursorHistory([]);
              }}
              options={[
                { value: "", label: t("allAssignees") },
                ...assigneeOptions.map((assignee) => ({
                  value: assignee.id,
                  label: assignee.label,
                })),
              ]}
            />
            <div className="flex items-end">
              <CheckboxField
                label={t("vipOnly")}
                checked={vipOnly}
                onCheckedChange={(checked) => {
                  setVipOnly(checked);
                  setCursor(null);
                  setCursorHistory([]);
                }}
              />
            </div>
          </>
        }
        filtersLabel={t("filters")}
        onReset={() => {
          setStatusFilter("");
          setTaskTypeFilter("");
          setAssigneeFilter("");
          setVipOnly(false);
          setSearch("");
          setCursor(null);
          setCursorHistory([]);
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
            renderCell: (row) => (
              <div className="flex flex-wrap items-center gap-1.5">
                <span>
                  {row.outboundOrderNumber
                    ? `${row.outboundOrderNumber}${row.skuCode ? ` · ${row.skuCode}` : ""}`
                    : `${row.skuCode} — ${row.skuName}`}
                </span>
                {row.isVip ? <StatusBadge variant="warning">VIP</StatusBadge> : null}
                <StatusBadge variant="neutral">
                  {t(`taskTypes.${row.taskType}` as "taskTypes.putaway")}
                </StatusBadge>
                {row.needsTargetBin ? (
                  <StatusBadge variant="warning">{t("needsTargetBinBadge")}</StatusBadge>
                ) : null}
              </div>
            ),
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
                {t(`statuses.${row.status}` as "statuses.open")}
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
              <span className="font-medium">
                {row.outboundOrderNumber ?? row.skuCode}
              </span>
              <StatusBadge variant={row.status === "completed" ? "success" : "info"}>
                {t(`statuses.${row.status}` as "statuses.open")}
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

      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={cursorHistory.length === 0}
          onClick={() => {
            const previousCursor = cursorHistory[cursorHistory.length - 1] ?? null;
            setCursorHistory((prev) => prev.slice(0, -1));
            setCursor(previousCursor);
          }}
        >
          {t("pagination.previous")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={!hasNext || !nextCursor}
          onClick={() => {
            if (!nextCursor) return;
            setCursorHistory((prev) => [...prev, cursor]);
            setCursor(nextCursor);
          }}
        >
          {t("pagination.next")}
        </Button>
      </div>

      <FormDialog
        open={reassignTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReassignTarget(null);
        }}
        title={t("reassign")}
        description={t("reassignTargetLabel")}
        cancelLabel={t("cancel")}
        submitLabel={t("reassign")}
        pending={reassignPending}
        submitDisabled={reassignPending || !reassignConfirmed || !reassignWorkerId.trim()}
        onSubmit={async (event) => {
          event.preventDefault();
          if (!reassignTarget) return;
          setReassignPending(true);
          setErrorMessage(null);
          try {
            const res = await reassignCartPutbackTaskAction(
              warehouseId,
              reassignTarget.id,
              reassignWorkerId.trim(),
              reassignConfirmed,
            );
            if (!res.ok) {
              setErrorMessage(mapErrorMessage(res.errorCode));
              return;
            }
            setReassignTarget(null);
            await refetch();
            router.refresh();
          } finally {
            setReassignPending(false);
          }
        }}
      >
        <div className="space-y-3">
          {assigneeOptions.length > 0 ? (
            <SelectField
              label={t("columns.assignee")}
              value={reassignWorkerId}
              onChange={(event) => setReassignWorkerId(event.target.value)}
              options={assigneeOptions.map((assignee) => ({
                value: assignee.id,
                label: assignee.label,
              }))}
            />
          ) : (
            <TextField
              label={t("columns.assignee")}
              value={reassignWorkerId}
              onChange={(event) => setReassignWorkerId(event.target.value)}
            />
          )}
          <CheckboxField
            label={t("reassignConfirmLabel")}
            checked={reassignConfirmed}
            onCheckedChange={setReassignConfirmed}
          />
        </div>
      </FormDialog>

      <ReclaimTaskDialog
        open={reclaimTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReclaimTarget(null);
        }}
        warehouseId={warehouseId}
        taskId={reclaimTarget?.id ?? null}
        taskType={reclaimTarget?.taskType}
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
