"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { isValidUuid } from "@/shared/ids";
import {
  Button,
  CheckboxField,
  DataTable,
  EmptyState,
  ErrorAlert,
  FilterBar,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import {
  QUALITY_STATUSES,
  QUANT_LOCATION_TYPES,
  type QualityStatus,
  type QuantLocationType,
} from "../domain";
import type {
  ReconciliationSummary,
  StockQuantDirectoryItem,
  StockQuantListFilters,
} from "../service";
import { FefoPreviewDrawer } from "./fefo-preview-drawer";
import { LostAndFoundDialog } from "./lost-and-found-dialog";
import { ManualMoveDialog } from "./manual-move-dialog";
import type { InventorySelectItem } from "./types";

export function parseStockSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Omit<StockQuantListFilters, "limit"> {
  const first = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  };

  const rawQuality = first("quality_status");
  const qualityStatus: QualityStatus | undefined = QUALITY_STATUSES.includes(
    rawQuality as QualityStatus,
  )
    ? (rawQuality as QualityStatus)
    : undefined;

  const rawLocationType = first("location_type");
  const locationType: QuantLocationType | undefined = QUANT_LOCATION_TYPES.includes(
    rawLocationType as QuantLocationType,
  )
    ? (rawLocationType as QuantLocationType)
    : undefined;

  const rawZoneId = first("zone_id")?.trim();
  const zoneId = rawZoneId && isValidUuid(rawZoneId) ? rawZoneId : undefined;
  const unplacedOnly = first("unplaced_only") === "true" ? true : undefined;
  const search = first("search")?.trim() || undefined;
  const rawAfter = first("after")?.trim();
  const after = rawAfter && isValidUuid(rawAfter) ? rawAfter : undefined;
  const rawBefore = first("before")?.trim();
  const before = !after && rawBefore && isValidUuid(rawBefore) ? rawBefore : undefined;

  return { qualityStatus, locationType, zoneId, unplacedOnly, search, after, before };
}

export interface StockListClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly activeRole: string;
  readonly quants: readonly StockQuantDirectoryItem[];
  readonly reconciliation: ReconciliationSummary;
  readonly unplacedCommitmentsCount: number;
  readonly bins: readonly InventorySelectItem[];
  readonly zones: readonly InventorySelectItem[];
  readonly skus: readonly InventorySelectItem[];
  readonly batches: readonly InventorySelectItem[];
  readonly packagings: readonly InventorySelectItem[];
  readonly activeFilters: Omit<StockQuantListFilters, "limit">;
  readonly initialToastMessage?: string | null;
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
  readonly hasPrev: boolean;
  readonly prevCursor: string | null;
}

function qualityBadgeVariant(status: QualityStatus): "success" | "warning" | "danger" {
  if (status === "good") return "success";
  if (status === "quarantine") return "warning";
  return "danger";
}

export function StockListClient({
  locale,
  warehouseId,
  activeRole,
  quants,
  reconciliation,
  unplacedCommitmentsCount,
  bins,
  zones,
  skus,
  batches,
  packagings,
  activeFilters,
  initialToastMessage = null,
  hasNext,
  nextCursor,
  hasPrev,
  prevCursor,
}: StockListClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState(activeFilters.search ?? "");
  const [manualMovePrefill, setManualMovePrefill] = useState<{
    readonly sourceBinId?: string;
    readonly skuId?: string;
    readonly batchId?: string | null;
    readonly qualityStatus?: QualityStatus;
  } | null>(null);
  const [adjustmentOpen, setAdjustmentOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(initialToastMessage);

  const canManualMove = activeRole === "picker";
  const canAdjustLostAndFound = activeRole === "warehouse_manager";

  const binLabels: Record<string, string> = {};
  for (const bin of bins) {
    binLabels[bin.id] = bin.label;
  }

  function pushFilters(next: Omit<StockQuantListFilters, "limit">) {
    const params = new URLSearchParams();
    if (next.qualityStatus) params.set("quality_status", next.qualityStatus);
    if (next.locationType) params.set("location_type", next.locationType);
    if (next.zoneId) params.set("zone_id", next.zoneId);
    if (next.unplacedOnly) params.set("unplaced_only", "true");
    if (next.search && next.search.trim().length > 0) params.set("search", next.search.trim());
    if (next.after) params.set("after", next.after);
    if (next.before) params.set("before", next.before);
    const queryString = params.toString();
    router.push(`/${locale}/w/${warehouseId}/inventory${queryString ? `?${queryString}` : ""}`);
  }

  function handleMutationSuccess(message: string) {
    setToastMessage(message);
    router.refresh();
  }

  const activeFilterCount =
    (activeFilters.qualityStatus ? 1 : 0) +
    (activeFilters.locationType ? 1 : 0) +
    (activeFilters.zoneId ? 1 : 0) +
    (activeFilters.unplacedOnly ? 1 : 0) +
    (activeFilters.search ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("inventory.pages.stockTitle")}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {t("inventory.pages.stockSubtitle")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/${locale}/w/${warehouseId}/inventory/ledger`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("inventory.actions.viewLedger")}
          </Link>
          <Link
            href={`/${locale}/w/${warehouseId}/inventory/putaway-rules`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("inventory.actions.viewPutawayRules")}
          </Link>
          <Button type="button" variant="secondary" onClick={() => setPreviewOpen(true)}>
            {t("inventory.actions.fefoPreview")}
          </Button>
          {canManualMove ? (
            <Button type="button" onClick={() => setManualMovePrefill({})}>
              {t("inventory.actions.manualMove")}
            </Button>
          ) : null}
          {canAdjustLostAndFound ? (
            <Button type="button" onClick={() => setAdjustmentOpen(true)}>
              {t("inventory.actions.lostAndFoundAdjustment")}
            </Button>
          ) : null}
        </div>
      </div>

      {unplacedCommitmentsCount > 0 ? (
        <ErrorAlert
          variant="warning"
          message={`${t("inventory.unplacedAlert.title", { count: unplacedCommitmentsCount })} — ${t("inventory.unplacedAlert.description")}`}
        />
      ) : null}

      <section
        aria-label={t("inventory.reconciliation.title")}
        className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 sm:grid-cols-3"
      >
        <div>
          <p className="text-xs text-[var(--color-ink-muted)]">
            {t("inventory.reconciliation.physicalAndCartTotal")}
          </p>
          <p className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">
            {reconciliation.physicalAndCartOnHandTotal}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--color-ink-muted)]">
            {t("inventory.reconciliation.netBoundaryOffset")}
          </p>
          <p className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">
            {reconciliation.netBoundaryLedgerDelta}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--color-ink-muted)]">
            {t("inventory.reconciliation.discrepancy")}
          </p>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">
              {reconciliation.discrepancy}
            </span>
            <StatusBadge variant={reconciliation.discrepancy === 0 ? "success" : "danger"}>
              {reconciliation.discrepancy === 0 ? "0" : String(reconciliation.discrepancy)}
            </StatusBadge>
          </div>
        </div>
      </section>

      <FilterBar
        searchValue={searchInput}
        searchPlaceholder={t("inventory.fields.search")}
        searchAriaLabel={t("inventory.fields.search")}
        onSearchChange={(value) => {
          setSearchInput(value);
          pushFilters({
            ...activeFilters,
            search: value || undefined,
            after: undefined,
            before: undefined,
          });
        }}
        filtersLabel={t("inventory.actions.applyFilters")}
        closeFiltersLabel={t("inventory.actions.applyFilters")}
        activeFilterCount={activeFilterCount}
        resetLabel={t("inventory.actions.resetFilters")}
        onReset={() => {
          setSearchInput("");
          pushFilters({});
        }}
        filters={
          <div className="grid gap-3 sm:grid-cols-4">
            <SelectField
              label={t("inventory.fields.qualityStatus")}
              value={activeFilters.qualityStatus ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  qualityStatus: (e.target.value || undefined) as QualityStatus | undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={QUALITY_STATUSES.map((q) => ({
                value: q,
                label: t(`inventory.qualityStatuses.${q}`),
              }))}
            />
            <SelectField
              label={t("inventory.fields.location")}
              value={activeFilters.locationType ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  locationType: (e.target.value || undefined) as QuantLocationType | undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={QUANT_LOCATION_TYPES.map((locationType) => ({
                value: locationType,
                label: t(`inventory.locationTypes.${locationType}`),
              }))}
            />
            <SelectField
              label={t("inventory.fields.zone")}
              value={activeFilters.zoneId ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  zoneId: e.target.value || undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={zones.map((z) => ({ value: z.id, label: z.label }))}
            />
            <CheckboxField
              label={t("inventory.fields.unplacedOnly")}
              checked={Boolean(activeFilters.unplacedOnly)}
              onCheckedChange={(checked) =>
                pushFilters({
                  ...activeFilters,
                  unplacedOnly: checked ? true : undefined,
                  after: undefined,
                  before: undefined,
                })
              }
            />
          </div>
        }
      />

      <DataTable<StockQuantDirectoryItem>
        rows={quants}
        getRowKey={(row) => row.id}
        columns={[
          {
            key: "location",
            header: t("inventory.fields.bin"),
            renderCell: (row) => (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">
                  {row.locationType === "bin"
                    ? (row.binCanonicalAddress ?? row.locationId)
                    : `${t("inventory.locationTypes.cart_user")} (${row.locationId.slice(0, 8)})`}
                </span>
                {row.isBinFrozen ? (
                  <StatusBadge variant="warning">{t("inventory.flags.softFreeze")}</StatusBadge>
                ) : null}
              </div>
            ),
          },
          {
            key: "sku",
            header: t("inventory.fields.sku"),
            renderCell: (row) => `${row.skuCode} — ${row.skuName}`,
          },
          {
            key: "batch",
            header: t("inventory.fields.batch"),
            renderCell: (row) => row.batchNumber ?? "—",
          },
          {
            key: "quality",
            header: t("inventory.fields.qualityStatus"),
            renderCell: (row) => (
              <StatusBadge variant={qualityBadgeVariant(row.qualityStatus)}>
                {t(`inventory.qualityStatuses.${row.qualityStatus}`)}
              </StatusBadge>
            ),
          },
          {
            key: "onHand",
            header: t("inventory.fields.onHand"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.quantityOnHand}</span>,
          },
          {
            key: "allocated",
            header: t("inventory.fields.allocated"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.quantityAllocated}</span>,
          },
          {
            key: "available",
            header: t("inventory.fields.available"),
            align: "right",
            renderCell: (row) => (
              <span className="font-semibold tabular-nums">
                {row.quantityOnHand - row.quantityAllocated}
              </span>
            ),
          },
          {
            key: "expected",
            header: t("inventory.fields.expected"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.quantityExpected}</span>,
          },
          {
            key: "flag",
            header: t("inventory.fields.flag"),
            renderCell: (row) => (
              <div className="flex flex-wrap items-center gap-1.5">
                {row.hasUnplacedCommitment ? (
                  <StatusBadge variant="warning">{t("inventory.flags.unplaced")}</StatusBadge>
                ) : (
                  "—"
                )}
                {canManualMove && row.locationType === "bin" && !row.isBinFrozen ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setManualMovePrefill({
                        sourceBinId: row.locationId,
                        skuId: row.skuId,
                        batchId: row.batchId,
                        qualityStatus: row.qualityStatus,
                      })
                    }
                  >
                    {t("inventory.actions.manualMove")}
                  </Button>
                ) : null}
              </div>
            ),
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-sm font-medium text-[var(--color-ink)]">
                  {row.locationType === "bin"
                    ? (row.binCanonicalAddress ?? row.locationId)
                    : `${t("inventory.locationTypes.cart_user")} (${row.locationId.slice(0, 8)})`}
                </span>
                {row.isBinFrozen ? (
                  <StatusBadge variant="warning">{t("inventory.flags.softFreeze")}</StatusBadge>
                ) : null}
                {row.hasUnplacedCommitment ? (
                  <StatusBadge variant="warning">{t("inventory.flags.unplaced")}</StatusBadge>
                ) : null}
              </div>
              <StatusBadge variant={qualityBadgeVariant(row.qualityStatus)}>
                {t(`inventory.qualityStatuses.${row.qualityStatus}`)}
              </StatusBadge>
            </div>
            <p className="text-sm text-[var(--color-ink)]">
              {row.skuCode} — {row.skuName}
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {t("inventory.fields.batch")}: {row.batchNumber ?? "—"}
            </p>
            <div className="grid grid-cols-4 gap-2 text-xs tabular-nums text-[var(--color-ink-muted)]">
              <span>
                {t("inventory.fields.onHand")}: {row.quantityOnHand}
              </span>
              <span>
                {t("inventory.fields.allocated")}: {row.quantityAllocated}
              </span>
              <span>
                {t("inventory.fields.available")}: {row.quantityOnHand - row.quantityAllocated}
              </span>
              <span>
                {t("inventory.fields.expected")}: {row.quantityExpected}
              </span>
            </div>
            {canManualMove && row.locationType === "bin" && !row.isBinFrozen ? (
              <div className="pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setManualMovePrefill({
                      sourceBinId: row.locationId,
                      skuId: row.skuId,
                      batchId: row.batchId,
                      qualityStatus: row.qualityStatus,
                    })
                  }
                >
                  {t("inventory.actions.manualMove")}
                </Button>
              </div>
            ) : null}
          </div>
        )}
        emptyState={
          <EmptyState
            title={t("inventory.emptyStates.quantsTitle")}
            description={t("inventory.emptyStates.quantsDescription")}
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSearchInput("");
                  pushFilters({});
                }}
              >
                {t("inventory.actions.resetFilters")}
              </Button>
            }
          />
        }
      />

      {hasPrev || hasNext ? (
        <div className="flex items-center justify-between gap-2">
          <div>
            {hasPrev && prevCursor ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  pushFilters({ ...activeFilters, before: prevCursor, after: undefined })
                }
              >
                {t("inventory.pagination.previous")}
              </Button>
            ) : null}
          </div>
          <div>
            {hasNext && nextCursor ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  pushFilters({ ...activeFilters, after: nextCursor, before: undefined })
                }
              >
                {t("inventory.pagination.next")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {manualMovePrefill !== null ? (
        <ManualMoveDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setManualMovePrefill(null);
          }}
          locale={locale}
          warehouseId={warehouseId}
          bins={bins}
          skus={skus}
          batches={batches}
          packagings={packagings}
          initialSourceBinId={manualMovePrefill.sourceBinId}
          initialSkuId={manualMovePrefill.skuId}
          initialBatchId={manualMovePrefill.batchId}
          initialQualityStatus={manualMovePrefill.qualityStatus}
          onSuccess={handleMutationSuccess}
        />
      ) : null}

      {adjustmentOpen ? (
        <LostAndFoundDialog
          open={adjustmentOpen}
          onOpenChange={setAdjustmentOpen}
          locale={locale}
          warehouseId={warehouseId}
          bins={bins}
          skus={skus}
          batches={batches}
          onSuccess={handleMutationSuccess}
        />
      ) : null}

      {previewOpen ? (
        <FefoPreviewDrawer
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          locale={locale}
          warehouseId={warehouseId}
          skus={skus}
          batches={batches}
          binLabels={binLabels}
        />
      ) : null}

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
