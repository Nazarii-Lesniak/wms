"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { type LabelItemInput, LabelPrintDialog } from "@/shared/labels";
import { useIdleVisibilityGate } from "@/shared/polling";
import {
  Button,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorAlert,
  FilterBar,
  SelectField,
  StatusBadge,
  type StatusBadgeVariant,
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
import { AsnFormDialog, type AsnSelectOption } from "./asn-form-dialog";

export interface AsnDirectorySkuOption extends AsnSelectOption {
  readonly code: string;
  readonly barcode: string | null;
}

export interface AsnDirectoryClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly initialItems: readonly AsnDirectoryItem[];
  readonly initialNextCursor: string | null;
  readonly partners: readonly AsnSelectOption[];
  readonly skus: readonly AsnDirectorySkuOption[];
}

function badgeVariantForAsn(status: AsnStatus): StatusBadgeVariant {
  switch (status) {
    case "draft":
      return "neutral";
    case "expected":
      return "info";
    case "in_receiving":
      return "info";
    case "received":
    case "closed":
      return "success";
    case "discrepancy":
      return "warning";
    case "cancelled":
      return "danger";
  }
}

export function AsnDirectoryClient({
  warehouseId,
  locale,
  activeRole,
  initialItems,
  partners,
  skus,
}: AsnDirectoryClientProps) {
  const t = useTranslations("inbound");
  const router = useRouter();
  const { isPollingActive, refetchInterval } = useIdleVisibilityGate(90_000);

  const [items, setItems] = useState<readonly AsnDirectoryItem[]>(initialItems);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const canManageAsns =
    activeRole === "wms_operator" ||
    activeRole === "warehouse_manager" ||
    activeRole === "system_administrator";
  const canReceive = activeRole === "receiver";
  const canReviewDiscrepancy =
    activeRole === "warehouse_manager" || activeRole === "system_administrator";
  const canPrintLabels =
    activeRole === "receiver" || activeRole === "wms_operator" || activeRole === "picker";

  async function refreshFromApi(): Promise<void> {
    const params = new URLSearchParams();
    if (statusFilter) {
      params.set("status", statusFilter);
    }
    if (search.trim()) {
      params.set("search", search.trim());
    }
    const response = await fetch(`/api/w/${warehouseId}/inbound/asns?${params.toString()}`);
    if (response.status === 200) {
      const payload = (await response.json()) as { items?: readonly AsnDirectoryItem[] };
      if (Array.isArray(payload.items)) {
        setItems(payload.items);
      }
    }
  }

  useEffect(() => {
    if (!refetchInterval) {
      return;
    }
    const timer = window.setInterval(() => {
      void refreshFromApi();
    }, refetchInterval);
    return () => window.clearInterval(timer);
  });

  const filteredItems = items.filter((item) => {
    if (statusFilter && item.status !== statusFilter) {
      return false;
    }
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      return (
        item.asnNumber.toLowerCase().includes(needle) ||
        item.partnerName.toLowerCase().includes(needle)
      );
    }
    return true;
  });

  const labelItems: LabelItemInput[] = skus.slice(0, 10).map((sku) => ({
    kind: "sku",
    code: sku.code,
    title: sku.label,
    barcode: sku.barcode,
    batchCode: null,
    expiryDate: null,
    copies: 1,
  }));

  async function handleAction(fn: () => Promise<{ ok: boolean; errorMessage?: string }>) {
    setErrorMessage(null);
    const result = await fn();
    if (!result.ok) {
      setErrorMessage(result.errorMessage ?? "Operation failed.");
      return;
    }
    setToastMessage("ASN updated.");
    router.refresh();
    await refreshFromApi();
  }

  const columns: DataTableColumn<AsnDirectoryItem>[] = [
    {
      key: "asnNumber",
      header: t("asnNumber"),
      renderCell: (row) => <span className="font-mono font-semibold">{row.asnNumber}</span>,
    },
    {
      key: "partnerName",
      header: t("supplier"),
      renderCell: (row) => row.partnerName,
    },
    {
      key: "status",
      header: "Status",
      renderCell: (row) => (
        <StatusBadge variant={badgeVariantForAsn(row.status)}>{row.status}</StatusBadge>
      ),
    },
    {
      key: "totals",
      header: t("quantity"),
      align: "right",
      renderCell: (row) => `${row.lineCount} / ${row.totalExpectedQuantity}`,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      renderCell: (row) => (
        <div className="flex justify-end gap-2">
          {canManageAsns && row.status === "draft" ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleAction(() => releaseAsnAction(warehouseId, row.id))}
              >
                {t("release")}
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => void handleAction(() => deleteDraftAsnAction(warehouseId, row.id))}
              >
                {t("delete")}
              </Button>
            </>
          ) : null}
          {canManageAsns && row.status === "expected" ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleAction(() => cancelAsnAction(warehouseId, row.id))}
            >
              {t("cancel")}
            </Button>
          ) : null}
          {canReceive && (row.status === "expected" || row.status === "in_receiving") ? (
            <Button
              type="button"
              variant="primary"
              onClick={async () => {
                if (row.status === "expected") {
                  const started = await startReceivingAsnAction(warehouseId, row.id);
                  if (!started.ok) {
                    setErrorMessage(started.errorMessage ?? "Failed to start receiving.");
                    return;
                  }
                }
                router.push(`/${locale}/w/${warehouseId}/inbound/${row.id}/receive`);
              }}
            >
              {row.status === "expected" ? t("startReceiving") : t("continueReceiving")}
            </Button>
          ) : null}
          {canReviewDiscrepancy && row.status === "discrepancy" ? (
            <Link href={`/${locale}/w/${warehouseId}/inbound/${row.id}/discrepancy`}>
              <Button type="button" variant="secondary">
                {t("reviewDiscrepancy")}
              </Button>
            </Link>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">{t("title")}</h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canReviewDiscrepancy ? (
            <Link href={`/${locale}/w/${warehouseId}/inbound/quarantine`}>
              <Button type="button" variant="secondary">
                {t("quarantineQueue")}
              </Button>
            </Link>
          ) : null}
          {canPrintLabels ? (
            <Button type="button" variant="secondary" onClick={() => setLabelsOpen(true)}>
              {t("printLabels")}
            </Button>
          ) : null}
          {canManageAsns ? (
            <Button type="button" variant="primary" onClick={() => setCreateOpen(true)}>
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
        filtersLabel={t("filters")}
        activeFilterCount={statusFilter ? 1 : 0}
        resetLabel={t("resetFilters")}
        onReset={() => {
          setSearch("");
          setStatusFilter("");
        }}
        filters={
          <SelectField
            label="Status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            options={[
              { value: "", label: t("allStatuses") },
              { value: "draft", label: "draft" },
              { value: "expected", label: "expected" },
              { value: "in_receiving", label: "in_receiving" },
              { value: "discrepancy", label: "discrepancy" },
              { value: "closed", label: "closed" },
              { value: "cancelled", label: "cancelled" },
            ]}
          />
        }
      />

      <DataTable
        rows={filteredItems}
        getRowKey={(row) => row.id}
        columns={columns}
        emptyState={
          <EmptyState
            title={t("emptyTitle")}
            description={t("emptyDescription")}
            action={
              canManageAsns ? (
                <Button type="button" variant="primary" onClick={() => setCreateOpen(true)}>
                  {t("createAsn")}
                </Button>
              ) : undefined
            }
          />
        }
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold">{row.asnNumber}</span>
              <StatusBadge variant={badgeVariantForAsn(row.status)}>{row.status}</StatusBadge>
            </div>
            <p className="text-sm text-[var(--color-ink-muted)]">{row.partnerName}</p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {row.lineCount} lines · {row.totalExpectedQuantity} units
            </p>
          </div>
        )}
      />

      <AsnFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        warehouseId={warehouseId}
        partners={partners}
        skus={skus}
        onSuccess={() => {
          setToastMessage("ASN created.");
          router.refresh();
          void refreshFromApi();
        }}
      />

      <LabelPrintDialog open={labelsOpen} onOpenChange={setLabelsOpen} items={labelItems} />

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
