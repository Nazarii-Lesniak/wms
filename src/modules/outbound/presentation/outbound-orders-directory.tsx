"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldAlert, Star } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useIdleVisibilityGate } from "@/shared/polling";
import {
  Button,
  CheckboxField,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorAlert,
  FilterBar,
  SelectField,
  StatusBadge,
  type StatusBadgeVariant,
} from "@/shared/ui";
import { OUTBOUND_ORDER_STATUSES, type OutboundOrderStatus } from "../domain";
import type { OutboundOrderDirectoryItem } from "../application/types";
import {
  allocateOutboundOrderAction,
  cancelOutboundOrderAction,
  setOutboundOrderVipAction,
} from "./actions";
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
  readonly canWrite: boolean;
  readonly canSupervisor: boolean;
}

const STATUS_BADGE_VARIANT: Readonly<Record<OutboundOrderStatus, StatusBadgeVariant>> = {
  new: "neutral",
  allocated: "info",
  in_picking: "info",
  picked: "info",
  checked: "warning",
  packed: "success",
  shipped: "success",
  cancelled: "neutral",
};

export function OutboundOrdersDirectory({
  warehouseId,
  locale,
  initialOrders,
  partners,
  skus,
  canWrite,
  canSupervisor,
}: OutboundOrdersDirectoryProps) {
  const t = useTranslations("outbound");
  const queryClient = useQueryClient();
  const isPollingActive = useIdleVisibilityGate(90_000);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [vipOnly, setVipOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OutboundOrderDirectoryItem | null>(null);
  const [supervisorOrder, setSupervisorOrder] = useState<OutboundOrderDirectoryItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (vipOnly) params.set("isVip", "true");
    if (search.trim()) params.set("search", search.trim());
    return params.toString();
  }, [statusFilter, vipOnly, search]);

  const { data: orders = initialOrders } = useQuery<readonly OutboundOrderDirectoryItem[]>({
    queryKey: ["outbound-orders", warehouseId, queryParams],
    initialData: queryParams === "" ? initialOrders : undefined,
    refetchInterval: isPollingActive ? 15_000 : false,
    queryFn: async () => {
      const response = await fetch(
        `/api/w/${warehouseId}/outbound/orders${queryParams ? `?${queryParams}` : ""}`,
        { cache: "no-store" },
      );
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = (await response.json()) as {
        readonly data?: { readonly items?: readonly OutboundOrderDirectoryItem[] };
      };
      return json.data?.items ?? [];
    },
  });

  function refreshOrders() {
    void queryClient.invalidateQueries({ queryKey: ["outbound-orders", warehouseId] });
  }

  async function handleAllocate(orderId: string) {
    setPendingOrderId(orderId);
    setActionError(null);
    try {
      const result = await allocateOutboundOrderAction(warehouseId, orderId);
      if (!result.ok) {
        setActionError(result.errorMessage);
        return;
      }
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
        setActionError(result.errorMessage);
        return;
      }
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
        reasonCode: "cancelled_by_customer",
      });
      if (!result.ok) {
        setActionError(result.errorMessage);
        return;
      }
      refreshOrders();
    } finally {
      setPendingOrderId(null);
    }
  }

  const columns: readonly DataTableColumn<OutboundOrderDirectoryItem>[] = [
    {
      key: "orderNumber",
      header: t("columns.orderNumber"),
      renderCell: (order) => (
        <div className="flex items-center gap-2">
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
        </div>
      ),
    },
    {
      key: "partner",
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
            <StatusBadge variant="danger">
              {t("holdBadge")}: {order.holdKind}
            </StatusBadge>
          ) : null}
        </div>
      ),
    },
    {
      key: "lines",
      header: t("columns.lines"),
      renderCell: (order) => (
        <span className="font-mono text-xs text-[var(--color-ink-muted)]">
          {order.lineCount} / {order.parcelCount}
        </span>
      ),
    },
    {
      key: "requestedQuantity",
      header: t("columns.requestedQuantity"),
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
          {canWrite && order.status === "new" ? (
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
            </>
          ) : null}

          {canWrite && (order.status === "allocated" || order.status === "in_picking") ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/pick`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.pick")}
            </Link>
          ) : null}

          {canWrite && order.status === "picked" ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/verify`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.verify")}
            </Link>
          ) : null}

          {canWrite && order.status === "checked" ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/pack`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.pack")}
            </Link>
          ) : null}

          {canWrite && order.status === "packed" ? (
            <Link
              href={`/${locale}/w/${warehouseId}/outbound/${order.id}/ship`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("actions.ship")}
            </Link>
          ) : null}

          {canSupervisor && order.status !== "shipped" && order.status !== "cancelled" ? (
            <>
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                disabled={pendingOrderId === order.id}
                onClick={() => void handleToggleVip(order)}
              >
                {t("actions.toggleVip")}
              </Button>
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
            </>
          ) : null}

          {canWrite && (order.status === "new" || order.status === "allocated") ? (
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

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">{t("title")}</h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("subtitle")}</p>
        </div>

        {canWrite ? (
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

      {actionError ? <ErrorAlert message={actionError} /> : null}

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("filters.searchPlaceholder")}
        searchAriaLabel={t("filters.searchPlaceholder")}
        filtersLabel={t("columns.status")}
        activeFilterCount={(statusFilter ? 1 : 0) + (vipOnly ? 1 : 0)}
        resetLabel={t("filters.allStatuses")}
        onReset={() => {
          setStatusFilter("");
          setVipOnly(false);
          setSearch("");
        }}
        filters={
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              label={t("columns.status")}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              placeholderOption={t("filters.allStatuses")}
              options={OUTBOUND_ORDER_STATUSES.map((status) => ({
                value: status,
                label: t(`statuses.${status}`),
              }))}
              className="min-h-11"
            />

            <CheckboxField
              label={t("filters.vipOnly")}
              checked={vipOnly}
              onCheckedChange={setVipOnly}
            />
          </div>
        }
      />

      {orders.length === 0 ? (
        <EmptyState title={t("noOrders")} description={t("noOrdersHint")} />
      ) : (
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
      )}

      <OutboundOrderFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        warehouseId={warehouseId}
        editingOrder={editingOrder}
        partners={partners}
        skus={skus}
        onSaved={refreshOrders}
      />

      <SupervisorExceptionDialog
        open={Boolean(supervisorOrder)}
        onOpenChange={(open) => {
          if (!open) setSupervisorOrder(null);
        }}
        warehouseId={warehouseId}
        order={supervisorOrder}
        onResolved={refreshOrders}
      />
    </div>
  );
}
