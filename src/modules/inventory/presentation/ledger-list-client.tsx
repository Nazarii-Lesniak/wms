"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { isValidUuid } from "@/shared/ids";
import { Button, DataTable, EmptyState, FilterBar, SelectField, StatusBadge } from "@/shared/ui";
import {
  LEDGER_LOCATION_TYPES,
  type LedgerLocationType,
  MOVEMENT_KINDS,
  type MovementKind,
  QUALITY_STATUSES,
  type QualityStatus,
  REASON_CODES,
  type ReasonCode,
} from "../domain";
import type {
  BoundaryTotalsSummary,
  StockLedgerDirectoryItem,
  StockLedgerListFilters,
} from "../service";

export function parseLedgerSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Omit<StockLedgerListFilters, "limit"> {
  const first = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  };

  const rawMovement = first("movement_kind");
  const movementKind: MovementKind | undefined = MOVEMENT_KINDS.includes(
    rawMovement as MovementKind,
  )
    ? (rawMovement as MovementKind)
    : undefined;

  const rawQuality = first("quality_status");
  const qualityStatus: QualityStatus | undefined = QUALITY_STATUSES.includes(
    rawQuality as QualityStatus,
  )
    ? (rawQuality as QualityStatus)
    : undefined;

  const rawLocationType = first("location_type");
  const locationType: LedgerLocationType | undefined = LEDGER_LOCATION_TYPES.includes(
    rawLocationType as LedgerLocationType,
  )
    ? (rawLocationType as LedgerLocationType)
    : undefined;

  const rawReasonCode = first("reason_code");
  const reasonCode: ReasonCode | undefined = REASON_CODES.includes(rawReasonCode as ReasonCode)
    ? (rawReasonCode as ReasonCode)
    : undefined;

  const rawSkuId = first("sku_id")?.trim();
  const skuId = rawSkuId && isValidUuid(rawSkuId) ? rawSkuId : undefined;

  const rawBatchId = first("batch_id")?.trim();
  const batchId = rawBatchId && isValidUuid(rawBatchId) ? rawBatchId : undefined;

  const rawLocationId = first("location_id")?.trim();
  const locationId = rawLocationId && isValidUuid(rawLocationId) ? rawLocationId : undefined;

  const search = first("search")?.trim() || undefined;
  const after = first("after")?.trim() || undefined;
  const before = !after ? first("before")?.trim() || undefined : undefined;

  return {
    skuId,
    batchId,
    locationId,
    locationType,
    movementKind,
    qualityStatus,
    reasonCode,
    search,
    after,
    before,
  };
}

function formatSignedOffset(value: number): string {
  if (value > 0) return `+${value}`;
  return String(value);
}

export interface LedgerListClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly entries: readonly StockLedgerDirectoryItem[];
  readonly boundaryTotals: BoundaryTotalsSummary;
  readonly activeFilters: Omit<StockLedgerListFilters, "limit">;
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
  readonly hasPrev: boolean;
  readonly prevCursor: string | null;
}

export function LedgerListClient({
  locale,
  warehouseId,
  entries,
  boundaryTotals,
  activeFilters,
  hasNext,
  nextCursor,
  hasPrev,
  prevCursor,
}: LedgerListClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(activeFilters.search ?? "");

  function pushFilters(next: Omit<StockLedgerListFilters, "limit">) {
    const params = new URLSearchParams();
    if (next.skuId) params.set("sku_id", next.skuId);
    if (next.batchId) params.set("batch_id", next.batchId);
    if (next.locationId) params.set("location_id", next.locationId);
    if (next.locationType) params.set("location_type", next.locationType);
    if (next.movementKind) params.set("movement_kind", next.movementKind);
    if (next.qualityStatus) params.set("quality_status", next.qualityStatus);
    if (next.reasonCode) params.set("reason_code", next.reasonCode);
    if (next.search && next.search.trim().length > 0) params.set("search", next.search.trim());
    if (next.after) params.set("after", next.after);
    if (next.before) params.set("before", next.before);
    const queryString = params.toString();
    router.push(
      `/${locale}/w/${warehouseId}/inventory/ledger${queryString ? `?${queryString}` : ""}`,
    );
  }

  function formatEndpoint(
    locationType: StockLedgerDirectoryItem["fromLocationType"],
    locationId: string | null,
    binAddress: string | null,
  ): string {
    if (locationType === "bin") {
      return binAddress ?? locationId ?? t("inventory.locationTypes.bin");
    }
    if (locationType === "cart_user") {
      return `${t("inventory.locationTypes.cart_user")} (${(locationId ?? "").slice(0, 8)})`;
    }
    return t(`inventory.locationTypes.${locationType}`);
  }

  const activeFilterCount =
    (activeFilters.skuId ? 1 : 0) +
    (activeFilters.batchId ? 1 : 0) +
    (activeFilters.locationId ? 1 : 0) +
    (activeFilters.locationType ? 1 : 0) +
    (activeFilters.movementKind ? 1 : 0) +
    (activeFilters.qualityStatus ? 1 : 0) +
    (activeFilters.reasonCode ? 1 : 0) +
    (activeFilters.search ? 1 : 0);

  function formatTimestamp(dateValue: Date | string): string {
    const parsed = dateValue instanceof Date ? dateValue : new Date(dateValue);
    return Number.isNaN(parsed.getTime())
      ? "—"
      : parsed.toISOString().slice(0, 16).replace("T", " ");
  }

  function formatReason(row: StockLedgerDirectoryItem): string {
    if (!row.reasonCode) return "—";
    const label = t(`inventory.reasonCodes.${row.reasonCode}`);
    return row.reasonExplanation ? `${label}: ${row.reasonExplanation}` : label;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("inventory.pages.ledgerTitle")}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {t("inventory.pages.ledgerSubtitle")}
          </p>
        </div>
        <Link
          href={`/${locale}/w/${warehouseId}/inventory`}
          className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("inventory.actions.viewStock")}
        </Link>
      </div>

      <section className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 sm:grid-cols-3">
        <div>
          <p className="text-xs text-[var(--color-ink-muted)]">
            {t("inventory.reconciliation.externalSupplierNet")}
          </p>
          <p className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">
            {formatSignedOffset(boundaryTotals.externalSupplierNet)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--color-ink-muted)]">
            {t("inventory.reconciliation.lostAndFoundNet")}
          </p>
          <p className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">
            {formatSignedOffset(boundaryTotals.lostAndFoundNet)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--color-ink-muted)]">
            {t("inventory.reconciliation.shippedNet")}
          </p>
          <p className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">
            {formatSignedOffset(boundaryTotals.shippedNet)}
          </p>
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
              label={t("inventory.fields.locationType")}
              value={activeFilters.locationType ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  locationType: (e.target.value || undefined) as LedgerLocationType | undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={LEDGER_LOCATION_TYPES.map((locationType) => ({
                value: locationType,
                label: t(`inventory.locationTypes.${locationType}`),
              }))}
            />
            <SelectField
              label={t("inventory.fields.movementKind")}
              value={activeFilters.movementKind ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  movementKind: (e.target.value || undefined) as MovementKind | undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={MOVEMENT_KINDS.map((kind) => ({
                value: kind,
                label: t(`inventory.movementKinds.${kind}`),
              }))}
            />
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
              label={t("inventory.fields.reasonCode")}
              value={activeFilters.reasonCode ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  reasonCode: (e.target.value || undefined) as ReasonCode | undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={REASON_CODES.map((code) => ({
                value: code,
                label: t(`inventory.reasonCodes.${code}`),
              }))}
            />
          </div>
        }
      />

      <DataTable<StockLedgerDirectoryItem>
        rows={entries}
        getRowKey={(row) => row.id}
        columns={[
          {
            key: "createdAt",
            header: t("inventory.fields.createdAt"),
            renderCell: (row) => (
              <span className="font-mono text-xs tabular-nums">
                {formatTimestamp(row.createdAt)}
              </span>
            ),
          },
          {
            key: "movement",
            header: t("inventory.fields.movementKind"),
            renderCell: (row) => (
              <StatusBadge variant="info">
                {t(`inventory.movementKinds.${row.movementKind}`)}
              </StatusBadge>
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
              <StatusBadge variant="neutral">
                {t(`inventory.qualityStatuses.${row.qualityStatus}`)}
              </StatusBadge>
            ),
          },
          {
            key: "from",
            header: t("inventory.fields.fromLocation"),
            renderCell: (row) =>
              formatEndpoint(row.fromLocationType, row.fromLocationId, row.fromBinCanonicalAddress),
          },
          {
            key: "to",
            header: t("inventory.fields.toLocation"),
            renderCell: (row) =>
              formatEndpoint(row.toLocationType, row.toLocationId, row.toBinCanonicalAddress),
          },
          {
            key: "quantity",
            header: t("inventory.fields.quantity"),
            align: "right",
            renderCell: (row) => <span className="font-semibold tabular-nums">{row.quantity}</span>,
          },
          {
            key: "actor",
            header: t("inventory.fields.actor"),
            renderCell: (row) => row.actorDisplayName ?? row.actorUserId.slice(0, 8),
          },
          {
            key: "reason",
            header: t("inventory.fields.reasonCode"),
            renderCell: (row) => formatReason(row),
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge variant="info">
                  {t(`inventory.movementKinds.${row.movementKind}`)}
                </StatusBadge>
                <StatusBadge variant="neutral">
                  {t(`inventory.qualityStatuses.${row.qualityStatus}`)}
                </StatusBadge>
              </div>
              <span className="font-semibold tabular-nums">{row.quantity}</span>
            </div>
            <p className="text-sm text-[var(--color-ink)]">
              {row.skuCode} — {row.skuName}
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {formatEndpoint(
                row.fromLocationType,
                row.fromLocationId,
                row.fromBinCanonicalAddress,
              )}{" "}
              {"->"}{" "}
              {formatEndpoint(row.toLocationType, row.toLocationId, row.toBinCanonicalAddress)}
            </p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--color-ink-muted)]">
              <span className="font-mono tabular-nums">{formatTimestamp(row.createdAt)}</span>
              <span>
                {t("inventory.fields.batch")}: {row.batchNumber ?? "—"}
              </span>
              <span>
                {t("inventory.fields.actor")}: {row.actorDisplayName ?? row.actorUserId.slice(0, 8)}
              </span>
              <span>
                {t("inventory.fields.reasonCode")}: {formatReason(row)}
              </span>
            </div>
          </div>
        )}
        emptyState={
          <EmptyState
            title={t("inventory.emptyStates.ledgerTitle")}
            description={t("inventory.emptyStates.ledgerDescription")}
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
    </div>
  );
}
