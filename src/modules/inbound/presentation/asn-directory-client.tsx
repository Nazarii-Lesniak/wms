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
import type { AsnStatus } from "../domain";
import type { AsnDirectoryItem } from "../infrastructure";
import {
  cancelAsnAction,
  deleteDraftAsnAction,
  releaseAsnAction,
  startReceivingAsnAction,
} from "./actions";
import { AsnFormDialog, type AsnPackagingOption, type EditingAsnData } from "./asn-form-dialog";

export interface AsnDirectoryClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly initialItems: readonly AsnDirectoryItem[];
  readonly initialNextCursor: string | null;
  readonly partners: readonly { readonly id: string; readonly label: string }[];
  readonly skus: readonly {
    readonly id: string;
    readonly label: string;
    readonly code: string;
    readonly barcode: string | null;
  }[];
  readonly packagingOptions?: readonly AsnPackagingOption[];
}

function statusBadgeTone(status: AsnStatus) {
  switch (status) {
    case "draft":
      return "neutral" as const;
    case "expected":
      return "info" as const;
    case "in_receiving":
      return "info" as const;
    case "discrepancy":
      return "warning" as const;
    case "closed":
      return "success" as const;
    case "cancelled":
      return "danger" as const;
  }
}

export function parseAsnDetailToEditingData(payload: unknown): EditingAsnData {
  const record = payload as {
    readonly asn?: {
      readonly id: string;
      readonly asnNumber: string;
      readonly partnerId: string;
      readonly expectedArrivalDate: string | null;
      readonly notes: string | null;
    };
    readonly id?: string;
    readonly asnNumber?: string;
    readonly partnerId?: string;
    readonly expectedArrivalDate?: string | null;
    readonly notes?: string | null;
    readonly lines?: EditingAsnData["lines"];
  };
  if (record.asn) {
    return {
      id: record.asn.id,
      asnNumber: record.asn.asnNumber,
      partnerId: record.asn.partnerId,
      expectedArrivalDate: record.asn.expectedArrivalDate ?? null,
      notes: record.asn.notes ?? null,
      lines: record.lines ?? [],
    };
  }
  return {
    id: record.id ?? "",
    asnNumber: record.asnNumber ?? "",
    partnerId: record.partnerId ?? "",
    expectedArrivalDate: record.expectedArrivalDate ?? null,
    notes: record.notes ?? null,
    lines: record.lines ?? [],
  };
}

export function AsnDirectoryClient({
  warehouseId,
  locale,
  activeRole,
  initialItems,
  initialNextCursor,
  partners,
  skus,
  packagingOptions = [],
}: AsnDirectoryClientProps) {
  const t = useTranslations("inbound");
  const router = useRouter();
  const { isPollingActive, refetchInterval } = useIdleVisibilityGate();

  const [items, setItems] = useState<readonly AsnDirectoryItem[]>(initialItems);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [statusFilter, setStatusFilter] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("");
  const [skuFilter, setSkuFilter] = useState("");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingAsn, setEditingAsn] = useState<EditingAsnData | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const canManageAsns = activeRole === "wms_operator";
  const canReceive = activeRole === "receiver";
  const canSupervise = activeRole === "warehouse_manager";
  const canPrintLabels = ["receiver", "wms_operator", "picker"].includes(activeRole);
  const isUnfiltered = !statusFilter && !partnerFilter && !skuFilter && !search.trim();

  useEffect(() => {
    if (isUnfiltered) {
      setItems(initialItems);
      setNextCursor(initialNextCursor);
    }
  }, [initialItems, initialNextCursor, isUnfiltered]);

  const { data: polledPage, refetch } = useQuery({
    queryKey: ["inbound-asns", warehouseId, statusFilter, partnerFilter, skuFilter, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (partnerFilter) params.set("partnerId", partnerFilter);
      if (skuFilter) params.set("skuId", skuFilter);
      if (search.trim()) params.set("search", search.trim());
      const response = await fetch(`/api/w/${warehouseId}/inbound/asns?${params.toString()}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("Failed to fetch ASNs.");
      }
      return (await response.json()) as {
        items: AsnDirectoryItem[];
        next_cursor?: string | null;
      };
    },
    initialData: isUnfiltered
      ? { items: [...initialItems], next_cursor: initialNextCursor }
      : undefined,
    refetchOnMount: false,
    refetchInterval,
  });

  useEffect(() => {
    if (polledPage?.items) {
      setItems(polledPage.items);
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
        "RATE_LIMITED",
        "VALIDATION_ERROR",
      ].includes(errorCode)
    ) {
      return t(`errors.${errorCode}` as "errors.GENERIC");
    }
    return t("errors.GENERIC");
  }

  async function handleLoadMore() {
    if (!nextCursor) {
      return;
    }
    const params = new URLSearchParams({ after: nextCursor });
    if (statusFilter) params.set("status", statusFilter);
    if (partnerFilter) params.set("partnerId", partnerFilter);
    if (skuFilter) params.set("skuId", skuFilter);
    if (search.trim()) params.set("search", search.trim());

    const response = await fetch(`/api/w/${warehouseId}/inbound/asns?${params.toString()}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      setErrorMessage(t("errors.GENERIC"));
      return;
    }
    const payload = (await response.json()) as {
      items?: AsnDirectoryItem[];
      next_cursor?: string | null;
    };
    setItems((prev) => [...prev, ...(payload.items ?? [])]);
    setNextCursor(payload.next_cursor ?? null);
  }

  async function handleEditDraft(asnId: string) {
    setPendingId(asnId);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/w/${warehouseId}/inbound/asns/${asnId}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        setErrorMessage(t("errors.NOT_FOUND"));
        return;
      }
      const detail = parseAsnDetailToEditingData(await response.json());
      setEditingAsn(detail);
      setCreateOpen(true);
    } finally {
      setPendingId(null);
    }
  }

  async function runAction(
    asnId: string,
    work: () => Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }>,
    nextRoute?: string,
  ) {
    setErrorMessage(null);
    setPendingId(asnId);
    try {
      const result = await work();
      if (!result.ok) {
        setErrorMessage(mapErrorMessage(result.errorCode));
        return;
      }
      if (nextRoute) {
        router.push(nextRoute);
      } else {
        setToastMessage(t("save"));
        router.refresh();
        void refetch();
      }
    } finally {
      setPendingId(null);
    }
  }

  function renderRowActions(row: AsnDirectoryItem) {
    return (
      <div className="flex flex-wrap gap-2">
        {row.status === "draft" && canManageAsns ? (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={pendingId === row.id}
              onClick={() => void handleEditDraft(row.id)}
            >
              {t("editAsn")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pendingId === row.id}
              onClick={() => runAction(row.id, () => releaseAsnAction(warehouseId, row.id))}
            >
              {t("release")}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={pendingId === row.id}
              onClick={() => runAction(row.id, () => deleteDraftAsnAction(warehouseId, row.id))}
            >
              {t("delete")}
            </Button>
          </>
        ) : null}
        {row.status === "expected" && canManageAsns ? (
          <Button
            type="button"
            variant="danger"
            disabled={pendingId === row.id}
            onClick={() => runAction(row.id, () => cancelAsnAction(warehouseId, row.id))}
          >
            {t("cancel")}
          </Button>
        ) : null}
        {row.status === "expected" && canReceive ? (
          <Button
            type="button"
            variant="primary"
            disabled={pendingId === row.id}
            onClick={() =>
              runAction(
                row.id,
                () => startReceivingAsnAction(warehouseId, row.id),
                `/${locale}/w/${warehouseId}/inbound/${row.id}/receive`,
              )
            }
          >
            {t("startReceiving")}
          </Button>
        ) : null}
        {row.status === "in_receiving" && canReceive ? (
          <Link
            href={`/${locale}/w/${warehouseId}/inbound/${row.id}/receive`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
          >
            {t("continueReceiving")}
          </Link>
        ) : null}
        {row.status === "discrepancy" && canSupervise ? (
          <Link
            href={`/${locale}/w/${warehouseId}/inbound/${row.id}/discrepancy`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("reviewDiscrepancy")}
          </Link>
        ) : null}
      </div>
    );
  }

  const labelItems = skus.slice(0, 20).map((sku) => ({
    kind: "sku" as const,
    code: sku.code,
    title: sku.label,
    barcode: sku.barcode,
    batchCode: null,
    expiryDate: null,
    copies: 1,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--color-ink)]">{t("title")}</h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canPrintLabels ? (
            <Button type="button" variant="secondary" onClick={() => setLabelsOpen(true)}>
              {t("printLabels")}
            </Button>
          ) : null}
          {canSupervise ? (
            <Link
              href={`/${locale}/w/${warehouseId}/inbound/quarantine`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t("quarantineQueue")}
            </Link>
          ) : null}
          {canManageAsns ? (
            <Button
              type="button"
              onClick={() => {
                setEditingAsn(null);
                setCreateOpen(true);
              }}
            >
              {t("createAsn")}
            </Button>
          ) : null}
        </div>
      </div>

      {!isPollingActive ? <ErrorAlert variant="info" message={t("pollingPaused")} /> : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <FilterBar
        searchValue={search}
        searchPlaceholder={t("searchPlaceholder")}
        searchAriaLabel={t("searchPlaceholder")}
        onSearchChange={setSearch}
        activeFilterCount={[statusFilter, partnerFilter, skuFilter].filter(Boolean).length}
        filters={
          <>
            <SelectField
              label={t("columns.status")}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              options={[
                { value: "", label: t("allStatuses") },
                { value: "draft", label: t("statuses.draft") },
                { value: "expected", label: t("statuses.expected") },
                { value: "in_receiving", label: t("statuses.in_receiving") },
                { value: "discrepancy", label: t("statuses.discrepancy") },
                { value: "closed", label: t("statuses.closed") },
                { value: "cancelled", label: t("statuses.cancelled") },
              ]}
            />
            <SelectField
              label={t("supplier")}
              value={partnerFilter}
              onChange={(event) => setPartnerFilter(event.target.value)}
              options={[
                { value: "", label: t("allPartners") },
                ...partners.map((partner) => ({ value: partner.id, label: partner.label })),
              ]}
            />
            <SelectField
              label={t("skuLabel")}
              value={skuFilter}
              onChange={(event) => setSkuFilter(event.target.value)}
              options={[
                { value: "", label: t("allSkus") },
                ...skus.map((sku) => ({ value: sku.id, label: sku.label })),
              ]}
            />
          </>
        }
        filtersLabel={t("filters")}
        onReset={() => {
          setStatusFilter("");
          setPartnerFilter("");
          setSkuFilter("");
          setSearch("");
        }}
        resetLabel={t("resetFilters")}
      />

      <DataTable
        rows={items}
        getRowKey={(row) => row.id}
        emptyState={
          <EmptyState
            title={t("emptyTitle")}
            description={t("emptyDescription")}
            action={
              canManageAsns ? (
                <Button
                  type="button"
                  onClick={() => {
                    setEditingAsn(null);
                    setCreateOpen(true);
                  }}
                >
                  {t("createAsn")}
                </Button>
              ) : undefined
            }
          />
        }
        columns={[
          {
            key: "asnNumber",
            header: t("columns.asn"),
            renderCell: (row) => <span className="font-mono font-medium">{row.asnNumber}</span>,
          },
          {
            key: "partner",
            header: t("columns.supplier"),
            renderCell: (row) => row.partnerName,
          },
          {
            key: "status",
            header: t("columns.status"),
            renderCell: (row) => (
              <StatusBadge variant={statusBadgeTone(row.status)}>
                {t(`statuses.${row.status}`)}
              </StatusBadge>
            ),
          },
          {
            key: "lines",
            header: t("columns.lines"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.lineCount}</span>,
          },
          {
            key: "qty",
            header: t("columns.expectedQuantity"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.totalExpectedQuantity}</span>,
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
              <span className="font-mono font-semibold">{row.asnNumber}</span>
              <StatusBadge variant={statusBadgeTone(row.status)}>
                {t(`statuses.${row.status}`)}
              </StatusBadge>
            </div>
            <p className="text-sm text-[var(--color-ink-muted)]">{row.partnerName}</p>
            <p className="text-xs tabular-nums text-[var(--color-ink-muted)]">
              {t("columns.lines")}: {row.lineCount} · {t("columns.expectedQuantity")}:{" "}
              {row.totalExpectedQuantity}
            </p>
            {renderRowActions(row)}
          </div>
        )}
      />

      {nextCursor ? (
        <div className="flex justify-center">
          <Button type="button" variant="secondary" onClick={handleLoadMore}>
            {t("loadMore")}
          </Button>
        </div>
      ) : null}

      <AsnFormDialog
        open={createOpen}
        onOpenChange={(nextOpen) => {
          setCreateOpen(nextOpen);
          if (!nextOpen) {
            setEditingAsn(null);
          }
        }}
        warehouseId={warehouseId}
        partners={partners}
        skus={skus}
        packagingOptions={packagingOptions}
        editingAsn={editingAsn}
        onSaved={() => {
          router.refresh();
          void refetch();
        }}
      />

      {canPrintLabels ? (
        <LabelPrintDialog
          open={labelsOpen}
          onOpenChange={setLabelsOpen}
          warehouseId={warehouseId}
          items={labelItems}
        />
      ) : null}

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
