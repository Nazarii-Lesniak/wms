"use client";

import { Boxes, Eye, Lock, LockOpen, Pencil, Plus, Power, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import {
  Button,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorAlert,
  FilterBar,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import { type StorageMode, type TopologyCapabilities, ZONE_TYPES, type ZoneType } from "../domain";
import type { ActiveBinQuotaSummary, BinSummaryDto, ZoneSummaryDto } from "../service";
import { BinFormDialog } from "./bin-form-dialog";
import { BulkBinGeneratorDialog } from "./bulk-bin-generator-dialog";
import type { TopologyDirectoryFilters } from "./search-params";
import { SoftFreezeDialog, type SoftFreezeTarget } from "./soft-freeze-dialog";
import { TopologyConfirmDialog, type TopologyConfirmTarget } from "./topology-confirm-dialog";
import { ZoneFormDialog } from "./zone-form-dialog";

export type { TopologyDirectoryFilters };

function formatLimitsSummary(
  bin: BinSummaryDto,
  unlimitedLabel: string,
  units: { readonly kg: string; readonly cm: string },
): string {
  const parts: string[] = [];
  if (bin.maxWeightKg !== null) {
    parts.push(`${bin.maxWeightKg} ${units.kg}`);
  }
  const hasAnyDim = bin.maxLengthCm !== null || bin.maxWidthCm !== null || bin.maxHeightCm !== null;
  if (hasAnyDim) {
    parts.push(
      `${bin.maxLengthCm ?? "—"}×${bin.maxWidthCm ?? "—"}×${bin.maxHeightCm ?? "—"} ${units.cm}`,
    );
  }
  return parts.length > 0 ? parts.join(" · ") : unlimitedLabel;
}

export interface TopologyDirectoryClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly zones: readonly ZoneSummaryDto[];
  readonly bins: readonly BinSummaryDto[];
  readonly quotaSummary: ActiveBinQuotaSummary;
  readonly capabilities: TopologyCapabilities;
  readonly activeFilters: TopologyDirectoryFilters;
  readonly currentQueryString: string;
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
  readonly invalidQuery: boolean;
  readonly initialDeletedToast?: boolean;
  readonly initialReadinessWarningZoneType?: ZoneType | null;
}

export function TopologyDirectoryClient({
  locale,
  warehouseId,
  zones,
  bins,
  quotaSummary,
  capabilities,
  activeFilters,
  currentQueryString,
  hasNext,
  nextCursor,
  invalidQuery,
  initialDeletedToast = false,
  initialReadinessWarningZoneType = null,
}: TopologyDirectoryClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState(activeFilters.search ?? "");
  const [zoneDialogOpen, setZoneDialogOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<ZoneSummaryDto | null>(null);
  const [binDialogOpen, setBinDialogOpen] = useState(false);
  const [editingBin, setEditingBin] = useState<BinSummaryDto | null>(null);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<TopologyConfirmTarget | null>(null);
  const [freezeTarget, setFreezeTarget] = useState<SoftFreezeTarget | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(
    initialDeletedToast ? t("topology.toasts.binDeleted") : null,
  );
  const [readinessWarningZoneType, setReadinessWarningZoneType] = useState<ZoneType | null>(
    initialReadinessWarningZoneType,
  );

  useEffect(() => {
    setSearchInput(activeFilters.search ?? "");
  }, [activeFilters.search]);

  useEffect(() => {
    if (!initialDeletedToast && !initialReadinessWarningZoneType) {
      return;
    }
    const baseHref = `/${locale}/w/${warehouseId}/topology${
      currentQueryString ? `?${currentQueryString}` : ""
    }`;
    router.replace(baseHref);
  }, [
    currentQueryString,
    initialDeletedToast,
    initialReadinessWarningZoneType,
    locale,
    router,
    warehouseId,
  ]);

  const pushUpdatedFilters = useCallback(
    (next: TopologyDirectoryFilters) => {
      const params = new URLSearchParams();
      if (next.search?.trim()) params.set("search", next.search.trim());
      if (next.zoneId) params.set("zone_id", next.zoneId);
      if (next.zoneType) params.set("zone_type", next.zoneType);
      if (next.storageMode) params.set("storage_mode", next.storageMode);
      if (next.isActive !== undefined) params.set("is_active", String(next.isActive));
      if (next.isFrozen !== undefined) params.set("is_frozen", String(next.isFrozen));
      if (next.after) params.set("after", next.after);
      const qs = params.toString();
      router.replace(`/${locale}/w/${warehouseId}/topology${qs ? `?${qs}` : ""}`);
    },
    [locale, router, warehouseId],
  );

  // Debounce barcode search ~250ms before updating URL search params.
  useEffect(() => {
    if (searchInput === (activeFilters.search ?? "")) {
      return;
    }
    const timer = setTimeout(() => {
      pushUpdatedFilters({ ...activeFilters, search: searchInput, after: undefined });
    }, 250);
    return () => clearTimeout(timer);
  }, [activeFilters, pushUpdatedFilters, searchInput]);

  const activeFilterCount =
    (activeFilters.zoneId ? 1 : 0) +
    (activeFilters.zoneType ? 1 : 0) +
    (activeFilters.storageMode ? 1 : 0) +
    (activeFilters.isActive !== undefined ? 1 : 0) +
    (activeFilters.isFrozen !== undefined ? 1 : 0);

  function buildDetailHref(binId: string): string {
    const suffix = currentQueryString ? `?returnTo=${encodeURIComponent(currentQueryString)}` : "";
    return `/${locale}/w/${warehouseId}/topology/bins/${binId}${suffix}`;
  }

  function renderBinActionButtons(bin: BinSummaryDto) {
    const iconBtnClass =
      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8 md:min-w-8";

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          href={buildDetailHref(bin.id)}
          aria-label={`${t("topology.detailsCta")} ${bin.canonicalAddress}`}
          title={t("topology.detailsCta")}
          className={iconBtnClass}
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
        </Link>

        {capabilities.canConfigureTopology ? (
          <>
            <button
              type="button"
              aria-label={`${t("topology.editBinCta")} ${bin.canonicalAddress}`}
              title={t("topology.editBinCta")}
              disabled={!bin.isActive || bin.isFrozen}
              onClick={() => {
                setEditingBin(bin);
                setBinDialogOpen(true);
              }}
              className={iconBtnClass}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
            {bin.isActive ? (
              <button
                type="button"
                aria-label={`${t("topology.deactivateCta")} ${bin.canonicalAddress}`}
                title={t("topology.deactivateCta")}
                disabled={bin.isFrozen}
                onClick={() =>
                  setConfirmTarget({
                    kind: "deactivateBin",
                    binId: bin.id,
                    canonicalAddress: bin.canonicalAddress,
                  })
                }
                className={iconBtnClass}
              >
                <Power className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                aria-label={`${t("topology.reactivateCta")} ${bin.canonicalAddress}`}
                title={t("topology.reactivateCta")}
                onClick={() =>
                  setConfirmTarget({
                    kind: "reactivateBin",
                    binId: bin.id,
                    canonicalAddress: bin.canonicalAddress,
                  })
                }
                className={iconBtnClass}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </>
        ) : null}

        {capabilities.canManageSoftFreeze && bin.isActive ? (
          bin.isFrozen ? (
            <button
              type="button"
              aria-label={`${t("topology.unblockCta")} ${bin.canonicalAddress}`}
              title={t("topology.unblockCta")}
              onClick={() =>
                setFreezeTarget({
                  mode: "unblock",
                  binId: bin.id,
                  canonicalAddress: bin.canonicalAddress,
                })
              }
              className={iconBtnClass}
            >
              <LockOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              aria-label={`${t("topology.freezeCta")} ${bin.canonicalAddress}`}
              title={t("topology.freezeCta")}
              onClick={() =>
                setFreezeTarget({
                  mode: "freeze",
                  binId: bin.id,
                  canonicalAddress: bin.canonicalAddress,
                })
              }
              className={iconBtnClass}
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        ) : null}
      </div>
    );
  }

  const columns: DataTableColumn<BinSummaryDto>[] = [
    {
      key: "canonicalAddress",
      header: t("topology.fields.canonicalAddress"),
      renderCell: (row) => (
        <Link
          href={buildDetailHref(row.id)}
          className="font-mono text-sm font-semibold text-[var(--color-accent)] hover:underline"
        >
          {row.canonicalAddress}
        </Link>
      ),
    },
    {
      key: "zone",
      header: t("topology.fields.targetZone"),
      renderCell: (row) => (
        <span className="text-sm text-[var(--color-ink)]">
          {row.zoneCode} ({t(`topology.zoneTypes.${row.zoneType}`)})
        </span>
      ),
    },
    {
      key: "mode",
      header: t("topology.fields.storageMode"),
      renderCell: (row) => t(`topology.storageModes.${row.storageMode}`),
    },
    {
      key: "pickSequence",
      header: t("topology.fields.pickSequence"),
      align: "left",
      renderCell: (row) => <span className="tabular-nums">{row.pickSequence ?? "—"}</span>,
    },
    {
      key: "limits",
      header: t("topology.fields.maxWeightKg"),
      renderCell: (row) => (
        <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
          {formatLimitsSummary(row, t("topology.fields.unlimited"), {
            kg: t("topology.units.kg"),
            cm: t("topology.units.cm"),
          })}
        </span>
      ),
    },
    {
      key: "status",
      header: t("topology.fields.status"),
      renderCell: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge variant={row.isActive ? "success" : "neutral"}>
            {t(row.isActive ? "topology.badges.active" : "topology.badges.inactive")}
          </StatusBadge>
          {row.isFrozen ? (
            <StatusBadge variant="warning">
              {row.currentFreezeReasonCode
                ? t(`topology.freezeReasons.${row.currentFreezeReasonCode}`)
                : t("topology.badges.frozen")}
            </StatusBadge>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: t("topology.fields.actions"),
      renderCell: renderBinActionButtons,
    },
  ];

  const isEmptyWarehouse =
    zones.length === 0 && bins.length === 0 && activeFilterCount === 0 && !activeFilters.search;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
              {t("topology.title")}
            </h1>
            <StatusBadge
              variant={
                quotaSummary.activeBinCount >= quotaSummary.activeBinCap ? "warning" : "info"
              }
            >
              {t("topology.quotaBadge", {
                active: quotaSummary.activeBinCount,
                cap: quotaSummary.activeBinCap,
              })}
            </StatusBadge>
          </div>
          {!capabilities.canConfigureTopology && !capabilities.canManageSoftFreeze ? (
            <p className="text-sm text-[var(--color-ink-muted)]">{t("topology.readOnlyHint")}</p>
          ) : null}
        </div>

        {capabilities.canConfigureTopology ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setEditingZone(null);
                setZoneDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("topology.createZoneCta")}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={zones.length === 0}
              onClick={() => {
                setEditingBin(null);
                setBinDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("topology.createBinCta")}</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={zones.length === 0}
              onClick={() => setBulkDialogOpen(true)}
            >
              <Boxes className="h-4 w-4" aria-hidden="true" />
              <span>{t("topology.bulkGenerateCta")}</span>
            </Button>
          </div>
        ) : null}
      </div>

      {readinessWarningZoneType ? (
        <ErrorAlert
          variant="warning"
          message={t("topology.readinessWarning", {
            zoneType: t(`topology.zoneTypes.${readinessWarningZoneType}`),
          })}
        />
      ) : null}

      {invalidQuery ? (
        <div className="space-y-3">
          <ErrorAlert variant="error" message={t("errors.VALIDATION_ERROR")} />
          <Button type="button" variant="secondary" onClick={() => pushUpdatedFilters({})}>
            {t("topology.resetFilters")}
          </Button>
        </div>
      ) : null}

      {zones.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--color-ink-muted)]">
            {t("topology.zonesSectionTitle")}
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[...zones]
              .sort((left, right) => left.code.localeCompare(right.code))
              .map((zone) => {
                const selected = activeFilters.zoneId === zone.id;
                return (
                  <div
                    key={zone.id}
                    className={`flex items-center justify-between gap-2 rounded-[var(--radius-lg)] border px-4 py-2.5 transition-colors motion-reduce:transition-none ${
                      selected
                        ? "border-[var(--color-accent)] bg-[var(--color-nav-active-surface)]"
                        : "border-[var(--color-border)] bg-[var(--color-surface-elevated)] hover:border-[var(--color-accent)]/50 hover:bg-[var(--color-surface-muted)]"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        pushUpdatedFilters({
                          ...activeFilters,
                          zoneId: selected ? undefined : zone.id,
                          after: undefined,
                        })
                      }
                      className="min-h-11 min-w-0 flex-1 text-left text-sm font-medium text-[var(--color-ink)]"
                    >
                      <span className="font-mono font-semibold">{zone.code}</span> ·{" "}
                      <span>{zone.displayName}</span>
                      <span className="block text-xs text-[var(--color-ink-muted)]">
                        {t(`topology.zoneTypes.${zone.zoneType}`)} ·{" "}
                        {t("topology.zonesBinSummary", {
                          total: zone.totalBinCount,
                          active: zone.activeBinCount,
                        })}
                      </span>
                    </button>
                    {capabilities.canConfigureTopology ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`${t("topology.editZoneTitle")} ${zone.code}`}
                          title={t("topology.editZoneTitle")}
                          onClick={() => {
                            setEditingZone(zone);
                            setZoneDialogOpen(true);
                          }}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] md:min-h-8 md:min-w-8"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t("topology.deleteZoneCta")} ${zone.code}`}
                          title={t("topology.deleteZoneCta")}
                          onClick={() =>
                            setConfirmTarget({
                              kind: "deleteZone",
                              zoneId: zone.id,
                              zoneCode: zone.code,
                            })
                          }
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-danger)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-danger-surface)] md:min-h-8 md:min-w-8"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
          </div>
        </section>
      ) : null}

      <FilterBar
        searchValue={searchInput}
        searchPlaceholder={t("topology.searchPlaceholder")}
        searchAriaLabel={t("topology.searchPlaceholder")}
        onSearchChange={setSearchInput}
        filtersLabel={t("topology.filtersButton")}
        closeFiltersLabel={t("topology.applyFilters")}
        activeFilterCount={activeFilterCount}
        resetLabel={t("topology.resetFilters")}
        onReset={() => {
          setSearchInput("");
          pushUpdatedFilters({});
        }}
        filters={
          <>
            <SelectField
              label={t("topology.fields.targetZone")}
              value={activeFilters.zoneId ?? ""}
              onChange={(event) =>
                pushUpdatedFilters({
                  ...activeFilters,
                  zoneId: event.target.value || undefined,
                  after: undefined,
                })
              }
              placeholderOption={t("topology.filters.allZones")}
              options={zones.map((z) => ({
                value: z.id,
                label: `${z.code} — ${z.displayName}`,
              }))}
            />
            <SelectField
              label={t("topology.fields.zoneType")}
              value={activeFilters.zoneType ?? ""}
              onChange={(event) =>
                pushUpdatedFilters({
                  ...activeFilters,
                  zoneType: event.target.value ? (event.target.value as ZoneType) : undefined,
                  after: undefined,
                })
              }
              placeholderOption={t("topology.filters.allZoneTypes")}
              options={ZONE_TYPES.map((typeValue) => ({
                value: typeValue,
                label: t(`topology.zoneTypes.${typeValue}`),
              }))}
            />
            <SelectField
              label={t("topology.fields.storageMode")}
              value={activeFilters.storageMode ?? ""}
              onChange={(event) =>
                pushUpdatedFilters({
                  ...activeFilters,
                  storageMode: event.target.value ? (event.target.value as StorageMode) : undefined,
                  after: undefined,
                })
              }
              placeholderOption={t("topology.filters.allModes")}
              options={[
                { value: "static", label: t("topology.storageModes.static") },
                { value: "dynamic", label: t("topology.storageModes.dynamic") },
              ]}
            />
            <SelectField
              label={t("topology.badges.active")}
              value={activeFilters.isActive === undefined ? "" : String(activeFilters.isActive)}
              onChange={(event) =>
                pushUpdatedFilters({
                  ...activeFilters,
                  isActive: event.target.value === "" ? undefined : event.target.value === "true",
                  after: undefined,
                })
              }
              placeholderOption={t("topology.filters.allActiveStates")}
              options={[
                { value: "true", label: t("topology.filters.activeOnly") },
                { value: "false", label: t("topology.filters.inactiveOnly") },
              ]}
            />
            <SelectField
              label={t("topology.badges.frozen")}
              value={activeFilters.isFrozen === undefined ? "" : String(activeFilters.isFrozen)}
              onChange={(event) =>
                pushUpdatedFilters({
                  ...activeFilters,
                  isFrozen: event.target.value === "" ? undefined : event.target.value === "true",
                  after: undefined,
                })
              }
              placeholderOption={t("topology.filters.allFreezeStates")}
              options={[
                { value: "true", label: t("topology.filters.frozenOnly") },
                { value: "false", label: t("topology.filters.unfrozenOnly") },
              ]}
            />
          </>
        }
      />

      {isEmptyWarehouse ? (
        <EmptyState
          title={t("topology.emptyTitle")}
          description={t("topology.emptyDescription")}
          action={
            capabilities.canConfigureTopology ? (
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setEditingZone(null);
                  setZoneDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t("topology.createZoneCta")}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable
          rows={bins}
          getRowKey={(row) => row.id}
          columns={columns}
          emptyState={
            <EmptyState
              title={t("topology.emptyFilterTitle")}
              description={t("topology.emptyFilterDescription")}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setSearchInput("");
                    pushUpdatedFilters({});
                  }}
                >
                  {t("topology.resetFilters")}
                </Button>
              }
            />
          }
          renderMobileCard={(row) => (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link
                  href={buildDetailHref(row.id)}
                  className="inline-flex min-h-11 items-center font-mono text-base font-semibold text-[var(--color-accent)] hover:underline"
                >
                  {row.canonicalAddress}
                </Link>
                <div className="flex flex-wrap gap-1.5">
                  <StatusBadge variant={row.isActive ? "success" : "neutral"}>
                    {t(row.isActive ? "topology.badges.active" : "topology.badges.inactive")}
                  </StatusBadge>
                  {row.isFrozen ? (
                    <StatusBadge variant="warning">
                      {row.currentFreezeReasonCode
                        ? t(`topology.freezeReasons.${row.currentFreezeReasonCode}`)
                        : t("topology.badges.frozen")}
                    </StatusBadge>
                  ) : null}
                </div>
              </div>
              <p className="text-sm text-[var(--color-ink-muted)]">
                {row.zoneCode} ({t(`topology.zoneTypes.${row.zoneType}`)}) ·{" "}
                {t(`topology.storageModes.${row.storageMode}`)} ·{" "}
                <span className="tabular-nums">
                  {t("topology.fields.pickSequence")}: {row.pickSequence ?? "—"}
                </span>
              </p>
              <p className="text-xs tabular-nums text-[var(--color-ink-muted)]">
                {formatLimitsSummary(row, t("topology.fields.unlimited"), {
                  kg: t("topology.units.kg"),
                  cm: t("topology.units.cm"),
                })}
              </p>
              {renderBinActionButtons(row)}
            </div>
          )}
        />
      )}

      {hasNext && nextCursor ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => pushUpdatedFilters({ ...activeFilters, after: nextCursor })}
          >
            {t("topology.nextPage")}
          </Button>
        </div>
      ) : null}

      <ZoneFormDialog
        open={zoneDialogOpen}
        onOpenChange={setZoneDialogOpen}
        locale={locale}
        warehouseId={warehouseId}
        zone={editingZone}
        onSuccess={(message) => {
          setToastMessage(message);
          router.refresh();
        }}
      />

      <BinFormDialog
        open={binDialogOpen}
        onOpenChange={setBinDialogOpen}
        locale={locale}
        warehouseId={warehouseId}
        zones={zones}
        bin={editingBin}
        onSuccess={(message) => {
          setToastMessage(message);
          router.refresh();
        }}
      />

      <BulkBinGeneratorDialog
        open={bulkDialogOpen}
        onOpenChange={setBulkDialogOpen}
        locale={locale}
        warehouseId={warehouseId}
        zones={zones}
        quotaSummary={quotaSummary}
        onSuccess={(message) => {
          setToastMessage(message);
          router.refresh();
        }}
      />

      <TopologyConfirmDialog
        target={confirmTarget}
        onClose={() => setConfirmTarget(null)}
        locale={locale}
        warehouseId={warehouseId}
        onSuccess={({ toastMessage: message, readinessWarningZoneType: warningType }) => {
          setToastMessage(message);
          setReadinessWarningZoneType(warningType ?? null);
          router.refresh();
        }}
      />

      <SoftFreezeDialog
        target={freezeTarget}
        onClose={() => setFreezeTarget(null)}
        locale={locale}
        warehouseId={warehouseId}
        onSuccess={({ toastMessage: message, readinessWarningZoneType: warningType }) => {
          setToastMessage(message);
          setReadinessWarningZoneType(warningType ?? null);
          router.refresh();
        }}
      />

      <Toast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </div>
  );
}
