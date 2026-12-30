"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Printer, ShieldAlert, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { type LabelItemInput, LabelPrintDialog } from "@/shared/labels";
import { useIdleVisibilityGate } from "@/shared/polling";
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorAlert,
  FilterBar,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import type { OutboundOrderDirectoryItem } from "../application/types";
import { OUTBOUND_HOLD_KINDS, OUTBOUND_ORDER_STATUSES, type OutboundOrderStatus } from "../domain";
import {
  allocateOutboundOrderAction,
  cancelOutboundOrderAction,
  setOutboundOrderVipAction,
} from "./actions";
import { mapOutboundActionError } from "./outbound-error-mapper";
import {
  OutboundOrderFormDialog,
  type OutboundPartnerOption,
  type OutboundSkuOption,
} from "./outbound-order-form-dialog";
import { SupervisorExceptionDialog } from "./supervisor-exception-dialog";

export interface OutboundOrdersDirectoryProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly initialOrders: readonly OutboundOrderDirectoryItem[];
  readonly partners: readonly OutboundPartnerOption[];
  readonly skus: readonly OutboundSkuOption[];
  readonly quarantineBins?: readonly { readonly id: string; readonly code: string }[];
  readonly freeWorkers?: readonly { readonly id: string; readonly label: string }[];
  readonly activeRole?: string;
  readonly canWrite: boolean;
  readonly canSupervisor: boolean;
}

const STATUS_BADGE_VARIANT: Record<
  OutboundOrderStatus,
  "neutral" | "info" | "warning" | "success" | "danger"
> = {
  new: "neutral",
  allocated: "info",
  in_picking: "warning",
  picked: "info",
  checked: "warning",
  packed: "success",
  shipped: "success",
  cancelled: "neutral",
};

interface OrdersPageResponse {
  readonly items: readonly OutboundOrderDirectoryItem[];
  readonly has_next: boolean;
  readonly has_prev: boolean;
  readonly next_cursor: string | null;
}

export function OutboundOrdersDirectory({
  warehouseId,
  locale,
  initialOrders,
  partners,
  skus,
  quarantineBins = [],
  freeWorkers = [],
  activeRole,
  canWrite,
  canSupervisor,
}: OutboundOrdersDirectoryProps) {
  const t = useTranslations("outbound");
  const queryClient = useQueryClient();
  const { isPollingActive, refetchInterval } = useIdleVisibilityGate();

  const isDispatcher = activeRole ? activeRole === "wms_operator" : canWrite;
  const isSupervisor = activeRole ? activeRole === "warehouse_manager" : canSupervisor;
  const isPicker = activeRole ? activeRole === "picker" : canWrite;
  const isChecker = activeRole ? activeRole === "checker" : canWrite;
  const isPacker = activeRole ? activeRole === "packer" : canWrite;
  const isLoader = activeRole ? activeRole === "loader" : canWrite;

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [partnerFilter, setPartnerFilter] = useState<string>("");
  const [skuFilter, setSkuFilter] = useState<string>("");
  const [holdFilter, setHoldFilter] = useState<string>("");
  const [vipOnly, setVipOnly] = useState(false);
  const [shortShippedOnly, setShortShippedOnly] = useState(false);
  const [cursorStack, setCursorStack] = useState<readonly (string | null)[]>([null]);

  const currentCursor = cursorStack[cursorStack.length - 1] ?? null;

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OutboundOrderDirectoryItem | null>(null);
  const [supervisorOrder, setSupervisorOrder] = useState<OutboundOrderDirectoryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OutboundOrderDirectoryItem | null>(null);
  const [reprintItems, setReprintItems] = useState<readonly LabelItemInput[]>([]);
  const [reprintOpen, setReprintOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (partnerFilter) params.set("partnerId", partnerFilter);
    if (skuFilter) params.set("skuId", skuFilter);
    if (holdFilter) params.set("holdKind", holdFilter);
    if (vipOnly) params.set("isVip", "true");
    if (shortShippedOnly) params.set("isShortShipped", "true");
    if (search.trim()) params.set("search", search.trim());
    if (currentCursor) params.set("after", currentCursor);
    return params.toString();
  }, [
    statusFilter,
    partnerFilter,
    skuFilter,
    holdFilter,
    vipOnly,
    shortShippedOnly,
    search,
    currentCursor,
  ]);

  const initialPage: OrdersPageResponse = {
    items: initialOrders,
    has_next: false,
    has_prev: false,
    next_cursor: null,
  };

  const { data: page = initialPage, isError: queryError } = useQuery<OrdersPageResponse>({
    queryKey: ["outbound-orders", warehouseId, queryParams],
    initialData: queryParams === "" ? initialPage : undefined,
    refetchInterval,
    queryFn: async () => {
      const response = await fetch(
        `/api/w/${warehouseId}/outbound/orders${queryParams ? `?${queryParams}` : ""}`,
        { cache: "no-store" },
      );
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = (await response.json()) as Partial<OrdersPageResponse>;
      return {
        items: json.items ?? [],
        has_next: Boolean(json.has_next),
        has_prev: Boolean(json.has_prev),
        next_cursor: json.next_cursor ?? null,
      };
    },
  });

  const orders = page.items;

  function refreshOrders() {
    void queryClient.invalidateQueries({ queryKey: ["outbound-orders", warehouseId] });
  }

  async function handleAllocate(orderId: string) {
    setPendingOrderId(orderId);
    setActionError(null);
    try {
      const result = await allocateOutboundOrderAction(warehouseId, orderId);
      if (!result.ok) {
        setActionError(mapOutboundActionError(t as never, result));
        return;
      }
      setToastMessage(t("actions.allocate"));
      refreshOrders();
    } finally {
      setPendingOrderId(null);
    }
  }

  async function handleToggleVip(order: OutboundOrderDirectoryItem) {
    setPendingOrderId(order.id);
    setActionError(null);
    try {
      const result = await setOutboundOrderVipAction(warehouseId, order.id, {
        isVip: !order.isVip,
      });
      if (!result.ok) {
        setActionError(mapOutboundActionError(t as never, result));
        return;
      }
      setToastMessage(t("actions.toggleVip"));
      refreshOrders();
    } finally {
      setPendingOrderId(null);
    }
  }

  async function handleCancel(orderId: string) {
    setPendingOrderId(orderId);
    setActionError(null);
    try {
      const result = await cancelOutboundOrderAction(warehouseId, orderId, {
        reasonCode: "customer_cancelled",
      });
      if (!result.ok) {
        setActionError(mapOutboundActionError(t as never, result));
        return;
      }
      setToastMessage(t("actions.cancel"));
      refreshOrders();
    } finally {
      setPendingOrderId(null);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    setPendingOrderId(deleteTarget.id);
    setActionError(null);
    try {
      const response = await fetch(`/api/w/${warehouseId}/outbound/orders/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (response.status < 200 || response.status >= 300) {
        const body = (await response.json().catch(() => null)) as {
          readonly code?: string;
          readonly details?: {
            readonly reason?: string;
            readonly requestedQuantity?: number;
            readonly availableQuantity?: number;
            readonly shortfall?: number;
            readonly nonStorageAvailableQuantity?: number;
          };
        } | null;
        setActionError(
          body?.code
            ? mapOutboundActionError(t as never, {
                errorCode: body.code,
                errorReason: body.details?.reason,
                errorDetails: body.details,
              })
            : t("errors.deleteFailed"),
        );
        return;
      }
      setDeleteTarget(null);
      setToastMessage(t("actions.delete"));
      refreshOrders();
    } finally {
      setPendingOrderId(null);
    }
  }

  async function handleOpenReprintLabels(order: OutboundOrderDirectoryItem) {
    setPendingOrderId(order.id);
    setActionError(null);
    try {
      const response = await fetch(
        `/api/w/${warehouseId}/outbound/orders/${order.id}/parcel-labels`,
        { cache: "no-store" },
      );
      if (response.status < 200 || response.status >= 300) {
        const body = (await response.json().catch(() => null)) as {
          readonly code?: string;
          readonly details?: {
            readonly reason?: string;
            readonly requestedQuantity?: number;
            readonly availableQuantity?: number;
            readonly shortfall?: number;
            readonly nonStorageAvailableQuantity?: number;
          };
        } | null;
        setActionError(
          body?.code
            ? mapOutboundActionError(t as never, {
                errorCode: body.code,
                errorReason: body.details?.reason,
                errorDetails: body.details,
              })
            : t("errors.loadFailed"),
        );
        return;
      }
      const meta = (await response.json()) as {
        readonly orderNumber: string;
        readonly partnerName: string;
        readonly expeditionBinCode: string;
        readonly parcels: readonly {
          readonly parcelId: string;
          readonly parcelSequence: number;
          readonly totalParcels: number;
          readonly parcelBarcode: string;
        }[];
      };
      setReprintItems(
        meta.parcels.map((parcel) => ({
          id: parcel.parcelId,
          kind: "shipping_parcel" as const,
          code: parcel.parcelBarcode,
          title: `${meta.orderNumber} (${parcel.parcelSequence}/${parcel.totalParcels})`,
          barcode: parcel.parcelBarcode,
          batchCode: null,
          expiryDate: null,
          copies: 1,
          orderNumber: meta.orderNumber,
          parcelSequence: parcel.parcelSequence,
          totalParcels: parcel.totalParcels,
          partnerName: meta.partnerName,
          expeditionBinCode: meta.expeditionBinCode,
        })),
      );
      setReprintOpen(true);
    } finally {
      setPendingOrderId(null);
    }
  }

  const columns: readonly DataTableColumn<OutboundOrderDirectoryItem>[] = [
    {
      key: "orderNumber",
      header: t("columns.orderNumber"),
      renderCell: (order) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-[var(--color-ink)]">
            {order.orderNumber}
          </span>
          {order.isVip ? (
            <StatusBadge variant="warning">
              <span className="inline-flex items-center gap-1">
                <Star className="h-3 w-3" aria-hidden="true" />
                {t("vipBadge")}
              </span>
            </StatusBadge>
          ) : null}
          {order.isShortShipped ? (
            <StatusBadge variant="warning">{t("shortShippedBadge")}</StatusBadge>
          ) : null}
        </div>
      ),
    },
    {
      key: "partnerName",
      header: t("columns.partner"),
      renderCell: (order) => (
        <span className="text-sm text-[var(--color-ink)]">{order.partnerName}</span>
      ),
    },
    {
      key: "status",
      header: t("columns.status"),
      renderCell: (order) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge variant={STATUS_BADGE_VARIANT[order.status]}>
            {t(`statuses.${order.status}`)}
          </StatusBadge>
          {order.holdKind ? (
            <StatusBadge variant="danger">{t(`holds.${order.holdKind}`)}</StatusBadge>
          ) : null}
        </div>
      ),
    },
    {
      key: "linesParcels",
      header: t("columns.linesParcels"),
      renderCell: (order) => (
        <span className="font-mono text-xs text-[var(--color-ink-muted)]">
          {order.lineCount} / {order.parcelCount}
        </span>
      ),
    },
    {
      key: "totalQuantity",
      header: t("columns.quantity"),
      renderCell: (order) => (
        <span className="font-mono text-xs text-[var(--color-ink)]">
          {order.totalRequestedQuantity}
        </span>
      ),
    },
    {
      key: "actions",
      header: t("columns.actions"),
      renderCell: (order) => (
        <div className="flex flex-wrap items-center gap-2">
          {isDispatcher && order.status === "new" ? (
            <>
              <Button
                type="button"
                className="min-h-11"
                disabled={pendingOrderId === order.id}
                onClick={() => void handleAllocate(order.id)}
              >
                {t("actions.allocate")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                onClick={() => {
                  setEditingOrder(order);
                  setFormOpen(true);
                }}
              >
                {t("actions.edit")}
              </Button>
              <Button
                type="button"
                variant="danger"
                className="min-h-11"
                disabled={pendingOrderId === order.id}
                onClick={() => setDeleteTarget(order)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{t("actions.delete")}</span>
              </Button>
            </>
          ) : null}

          {isPicker && (order.status === "allocated" || order.status === "in_picking") ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/pick`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.pick")}
            </Link>
          ) : null}

          {isChecker && order.status === "picked" && !order.holdKind ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/verify`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.verify")}
            </Link>
          ) : null}

          {isPacker && order.status === "checked" && !order.holdKind ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/pack`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.pack")}
            </Link>
          ) : null}

          {isLoader && order.status === "packed" && !order.holdKind ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/ship`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.ship")}
            </Link>
          ) : null}

          {(isPacker || isLoader) && order.status === "packed" ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={pendingOrderId === order.id}
              onClick={() => void handleOpenReprintLabels(order)}
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>{t("actions.reprintLabels")}</span>
            </Button>
          ) : null}

          {isSupervisor && (order.status === "new" || order.status === "allocated") ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={pendingOrderId === order.id}
              onClick={() => void handleToggleVip(order)}
            >
              {t("actions.toggleVip")}
            </Button>
          ) : null}

          {isSupervisor && order.status !== "shipped" && order.status !== "cancelled" ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              data-testid="supervisor-resolve-hold-button"
              onClick={() => setSupervisorOrder(order)}
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>{t("actions.resolveHold")}</span>
            </Button>
          ) : null}

          {(isDispatcher || isSupervisor) &&
          (order.status === "new" || order.status === "allocated") ? (
            <Button
              type="button"
              variant="danger"
              className="min-h-11"
              disabled={pendingOrderId === order.id}
              onClick={() => void handleCancel(order.id)}
            >
              {t("actions.cancel")}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const activeFilterCount =
    (statusFilter ? 1 : 0) +
    (partnerFilter ? 1 : 0) +
    (skuFilter ? 1 : 0) +
    (holdFilter ? 1 : 0) +
    (vipOnly ? 1 : 0) +
    (shortShippedOnly ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">{t("title")}</h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("subtitle")}</p>
        </div>

        {isDispatcher ? (
          <Button
            type="button"
            className="min-h-11"
            data-testid="create-outbound-order-button"
            onClick={() => {
              setEditingOrder(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t("createOrder")}</span>
          </Button>
        ) : null}
      </div>

      {!isPollingActive ? <ErrorAlert variant="info" message={t("pollingPaused")} /> : null}
      {queryError ? <ErrorAlert variant="error" message={t("errors.loadFailed")} /> : null}
      {actionError ? <ErrorAlert message={actionError} /> : null}
      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCursorStack([null]);
        }}
        searchPlaceholder={t("filters.searchPlaceholder")}
        searchAriaLabel={t("filters.searchPlaceholder")}
        filtersLabel={t("columns.status")}
        activeFilterCount={activeFilterCount}
        resetLabel={t("filters.reset")}
        onReset={() => {
          setStatusFilter("");
          setPartnerFilter("");
          setSkuFilter("");
          setHoldFilter("");
          setVipOnly(false);
          setShortShippedOnly(false);
          setSearch("");
          setCursorStack([null]);
        }}
        filters={
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              label={t("columns.status")}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setCursorStack([null]);
              }}
              placeholderOption={t("filters.allStatuses")}
              options={OUTBOUND_ORDER_STATUSES.map((status) => ({
                value: status,
                label: t(`statuses.${status}`),
              }))}
              className="min-h-11"
            />

            <SelectField
              label={t("columns.partner")}
              value={partnerFilter}
              onChange={(event) => {
                setPartnerFilter(event.target.value);
                setCursorStack([null]);
              }}
              placeholderOption={t("filters.allPartners")}
              options={partners.map((p) => ({ value: p.id, label: p.name }))}
              className="min-h-11"
            />

            <SelectField
              label={t("form.skuLabel")}
              value={skuFilter}
              onChange={(event) => {
                setSkuFilter(event.target.value);
                setCursorStack([null]);
              }}
              placeholderOption={t("filters.allSkus")}
              options={skus.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }))}
              className="min-h-11"
            />

            <SelectField
              label={t("filters.holdLabel")}
              value={holdFilter}
              onChange={(event) => {
                setHoldFilter(event.target.value);
                setCursorStack([null]);
              }}
              placeholderOption={t("filters.allHolds")}
              options={OUTBOUND_HOLD_KINDS.map((kind) => ({
                value: kind,
                label: t(`holds.${kind}`),
              }))}
              className="min-h-11"
            />

            <CheckboxField
              label={t("filters.vipOnly")}
              checked={vipOnly}
              onCheckedChange={(checked) => {
                setVipOnly(checked);
                setCursorStack([null]);
              }}
            />

            <CheckboxField
              label={t("filters.shortShippedOnly")}
              checked={shortShippedOnly}
              onCheckedChange={(checked) => {
                setShortShippedOnly(checked);
                setCursorStack([null]);
              }}
            />
          </div>
        }
      />

      {orders.length === 0 ? (
        <EmptyState title={t("noOrders")} description={t("noOrdersHint")} />
      ) : (
        <>
          <DataTable
            rows={orders}
            columns={columns}
            getRowKey={(order) => order.id}
            renderMobileCard={(order) => (
              <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-[var(--color-ink)]">
                    {order.orderNumber}
                  </span>
                  <StatusBadge variant={STATUS_BADGE_VARIANT[order.status]}>
                    {t(`statuses.${order.status}`)}
                  </StatusBadge>
                </div>
                <div className="text-sm text-[var(--color-ink-muted)]">{order.partnerName}</div>
                <div className="flex items-center justify-between text-xs text-[var(--color-ink-muted)]">
                  <span>
                    {order.lineCount} / {order.parcelCount}
                  </span>
                  <span className="font-mono">{order.totalRequestedQuantity}</span>
                </div>
                {columns[5]?.renderCell(order)}
              </div>
            )}
          />

          {cursorStack.length > 1 || page.has_next ? (
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                disabled={cursorStack.length <= 1}
                onClick={() => setCursorStack((prev) => prev.slice(0, -1))}
              >
                {t("pagination.previous")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                disabled={!page.has_next || !page.next_cursor}
                onClick={() => {
                  if (page.next_cursor) {
                    setCursorStack((prev) => [...prev, page.next_cursor]);
                  }
                }}
              >
                {t("pagination.next")}
              </Button>
            </div>
          ) : null}
        </>
      )}

      <OutboundOrderFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        warehouseId={warehouseId}
        editingOrder={editingOrder}
        partners={partners}
        skus={skus}
        onSaved={() => {
          setToastMessage(editingOrder ? t("editOrder") : t("createOrder"));
          refreshOrders();
        }}
      />

      <SupervisorExceptionDialog
        open={Boolean(supervisorOrder)}
        onOpenChange={(open) => {
          if (!open) setSupervisorOrder(null);
        }}
        warehouseId={warehouseId}
        order={supervisorOrder}
        quarantineBins={quarantineBins}
        freeWorkers={freeWorkers}
        onResolved={() => {
          setToastMessage(t("supervisor.submit"));
          refreshOrders();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t("actions.delete")}
        description={
          deleteTarget
            ? t("confirmDeleteDescription", { orderNumber: deleteTarget.orderNumber })
            : ""
        }
        confirmLabel={t("actions.delete")}
        cancelLabel={t("form.cancel")}
        pending={Boolean(deleteTarget && pendingOrderId === deleteTarget.id)}
        onConfirm={() => void handleDeleteConfirmed()}
      />

      <LabelPrintDialog
        open={reprintOpen}
        onOpenChange={setReprintOpen}
        mode="shipping_parcel"
        items={reprintItems}
        title={t("actions.reprintLabels")}
      />
    </div>
  );
}
