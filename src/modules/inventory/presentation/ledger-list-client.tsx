"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button, DataTable, EmptyState, FilterBar, SelectField, StatusBadge } from "@/shared/ui";
import { MOVEMENT_KINDS, type MovementKind, QUALITY_STATUSES, type QualityStatus } from "../domain";
import type {
  BoundaryTotalsSummary,
  StockLedgerDirectoryItem,
  StockLedgerListFilters,
} from "../service";

export function parseLedgerSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Omit<StockLedgerListFilters, "limit"> {
  const first = (key: string): string | undefined => {
    const val = raw[key];
    return typeof val === "string" ? val : Array.isArray(val) ? val[0] : undefined;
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

  const search = first("search")?.trim() || undefined;
  const after = first("after")?.trim() || undefined;

  return { movementKind, qualityStatus, search, after };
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
}

export function LedgerListClient({
  locale,
  warehouseId,
  entries,
  boundaryTotals,
  activeFilters,
  hasNext,
  nextCursor,
}: LedgerListClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(activeFilters.search ?? "");

  function pushFilters(next: Omit<StockLedgerListFilters, "limit">) {
    const params = new URLSearchParams();
    if (next.movementKind) params.set("movement_kind", next.movementKind);
    if (next.qualityStatus) params.set("quality_status", next.qualityStatus);
    if (next.search && next.search.trim().length > 0) params.set("search", next.search.trim());
    if (next.after) params.set("after", next.after);
    const qs = params.toString();
    router.push(`/${locale}/w/${warehouseId}/inventory/ledger${qs ? `?${qs}` : ""}`);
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
    (activeFilters.movementKind ? 1 : 0) +
    (activeFilters.qualityStatus ? 1 : 0) +
    (activeFilters.search ? 1 : 0);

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
        onSearchChange={(val) => {
          setSearchInput(val);
          pushFilters({ ...activeFilters, search: val || undefined, after: undefined });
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
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label={t("inventory.fields.movementKind")}
              value={activeFilters.movementKind ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  movementKind: (e.target.value || undefined) as MovementKind | undefined,
                  after: undefined,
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
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={QUALITY_STATUSES.map((q) => ({
                value: q,
                label: t(`inventory.qualityStatuses.${q}`),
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
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge variant="info">
                {t(`inventory.movementKinds.${row.movementKind}`)}
              </StatusBadge>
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
          </div>
        )}
        emptyState={
          <EmptyState
            title={t("inventory.emptyStates.ledgerTitle")}
            description={t("inventory.emptyStates.ledgerDescription")}
          />
        }
      />

      {hasNext && nextCursor ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => pushFilters({ ...activeFilters, after: nextCursor })}
          >
            {t("common.nextPage")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
