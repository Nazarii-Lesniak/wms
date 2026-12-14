"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  FilterBar,
  MediaThumbnail,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import type { CatalogCapabilities } from "../domain";
import type {
  ActiveSkuQuotaSummary,
  SkuCategorySummaryDto,
  SkuDirectoryListItemDto,
} from "../service";
import { CategoriesManagerDialog } from "./categories-manager-dialog";
import { SkuFormDialog } from "./sku-form-dialog";

export interface CatalogFiltersState {
  readonly categoryId?: string;
  readonly isActive?: boolean;
  readonly trackBatches?: boolean;
  readonly isHeld?: boolean;
  readonly search?: string;
  readonly after?: string;
}

export function parseCatalogSearchParams(raw: Record<string, string | string[] | undefined>): {
  readonly filters: CatalogFiltersState;
  readonly normalizedQueryString: string;
} {
  const firstValue = (key: string): string | undefined => {
    const val = raw[key];
    return typeof val === "string" ? val : Array.isArray(val) ? val[0] : undefined;
  };

  const categoryId = firstValue("category_id")?.trim() || undefined;
  const rawActive = firstValue("is_active");
  const isActive = rawActive === "true" ? true : rawActive === "false" ? false : undefined;
  const rawTrack = firstValue("track_batches");
  const trackBatches = rawTrack === "true" ? true : rawTrack === "false" ? false : undefined;
  const rawHeld = firstValue("is_held");
  const isHeld = rawHeld === "true" ? true : rawHeld === "false" ? false : undefined;
  const search = firstValue("search")?.trim() || undefined;
  const after = firstValue("after")?.trim() || undefined;

  const params = new URLSearchParams();
  if (categoryId) params.set("category_id", categoryId);
  if (isActive !== undefined) params.set("is_active", String(isActive));
  if (trackBatches !== undefined) params.set("track_batches", String(trackBatches));
  if (isHeld !== undefined) params.set("is_held", String(isHeld));
  if (search) params.set("search", search);
  if (after) params.set("after", after);

  return {
    filters: { categoryId, isActive, trackBatches, isHeld, search, after },
    normalizedQueryString: params.toString(),
  };
}

export interface CatalogListClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skus: readonly SkuDirectoryListItemDto[];
  readonly categories: readonly SkuCategorySummaryDto[];
  readonly quotaSummary: ActiveSkuQuotaSummary;
  readonly capabilities: CatalogCapabilities;
  readonly activeFilters: CatalogFiltersState;
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
}

export function CatalogListClient({
  locale,
  warehouseId,
  skus,
  categories,
  quotaSummary,
  capabilities,
  activeFilters,
  hasNext,
  nextCursor,
}: CatalogListClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState(activeFilters.search ?? "");
  const [createOpen, setCreateOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  function pushFilters(next: CatalogFiltersState) {
    const params = new URLSearchParams();
    if (next.categoryId) params.set("category_id", next.categoryId);
    if (next.isActive !== undefined) params.set("is_active", String(next.isActive));
    if (next.trackBatches !== undefined) params.set("track_batches", String(next.trackBatches));
    if (next.isHeld !== undefined) params.set("is_held", String(next.isHeld));
    if (next.search && next.search.trim().length > 0) params.set("search", next.search.trim());
    if (next.after) params.set("after", next.after);
    const queryString = params.toString();
    router.push(`/${locale}/w/${warehouseId}/catalog${queryString ? `?${queryString}` : ""}`);
  }

  const activeFilterCount = [
    activeFilters.categoryId ? 1 : 0,
    activeFilters.isActive !== undefined ? 1 : 0,
    activeFilters.trackBatches !== undefined ? 1 : 0,
    activeFilters.isHeld !== undefined ? 1 : 0,
    activeFilters.search ? 1 : 0,
  ].reduce((sum, item) => sum + item, 0);

  return (
    <div className="space-y-4">
      {toastMessage && (
        <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">{t("catalog.title")}</h1>
          <StatusBadge variant={quotaSummary.remainingActiveSkus === 0 ? "warning" : "info"}>
            <span className="tabular-nums">
              {t("catalog.quotaSummary", {
                used: quotaSummary.activeSkuCount,
                limit: quotaSummary.activeSkuCap,
              })}
            </span>
          </StatusBadge>
        </div>

        {capabilities.canWriteCatalog && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setCategoriesOpen(true)}>
              {t("catalog.manageCategories")}
            </Button>
            <Button onClick={() => setCreateOpen(true)}>{t("catalog.createSku")}</Button>
          </div>
        )}
      </div>

      <FilterBar
        searchValue={searchInput}
        searchPlaceholder={t("catalog.searchPlaceholder")}
        searchAriaLabel={t("catalog.searchPlaceholder")}
        onSearchChange={(next) => {
          setSearchInput(next);
          pushFilters({ ...activeFilters, search: next || undefined, after: undefined });
        }}
        filtersLabel={t("catalog.filters.allCategories")}
        activeFilterCount={activeFilterCount}
        resetLabel={t("catalog.resetFilters")}
        onReset={() => {
          setSearchInput("");
          pushFilters({});
        }}
        filters={
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              label={t("catalog.fields.category")}
              value={activeFilters.categoryId ?? ""}
              options={[
                { value: "", label: t("catalog.filters.allCategories") },
                ...categories.map((category) => ({
                  value: category.id,
                  label: category.name,
                })),
              ]}
              onChange={(event) =>
                pushFilters({
                  ...activeFilters,
                  categoryId: event.target.value || undefined,
                  after: undefined,
                })
              }
            />
            <SelectField
              label={t("staff.statusColumn")}
              value={activeFilters.isActive === undefined ? "" : String(activeFilters.isActive)}
              options={[
                { value: "", label: t("catalog.filters.allStatuses") },
                { value: "true", label: t("catalog.filters.activeOnly") },
                { value: "false", label: t("catalog.filters.inactiveOnly") },
              ]}
              onChange={(event) => {
                const value = event.target.value;
                pushFilters({
                  ...activeFilters,
                  isActive: value === "" ? undefined : value === "true",
                  after: undefined,
                });
              }}
            />
            <SelectField
              label={t("catalog.fields.trackBatches")}
              value={
                activeFilters.trackBatches === undefined ? "" : String(activeFilters.trackBatches)
              }
              options={[
                { value: "", label: t("catalog.filters.allTracking") },
                { value: "true", label: t("catalog.filters.batchTrackedOnly") },
              ]}
              onChange={(event) => {
                const value = event.target.value;
                pushFilters({
                  ...activeFilters,
                  trackBatches: value === "" ? undefined : value === "true",
                  after: undefined,
                });
              }}
            />
            <SelectField
              label={t("catalog.status.held")}
              value={activeFilters.isHeld === undefined ? "" : String(activeFilters.isHeld)}
              options={[
                { value: "", label: t("catalog.filters.allHoldStates") },
                { value: "true", label: t("catalog.filters.heldOnly") },
                { value: "false", label: t("catalog.filters.unheldOnly") },
              ]}
              onChange={(event) => {
                const value = event.target.value;
                pushFilters({
                  ...activeFilters,
                  isHeld: value === "" ? undefined : value === "true",
                  after: undefined,
                });
              }}
            />
          </div>
        }
      />

      <DataTable
        rows={skus}
        getRowKey={(row) => row.id}
        emptyState={
          <EmptyState
            title={t("catalog.emptyTitle")}
            description={t("catalog.emptyDescription")}
            action={
              activeFilterCount > 0 ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchInput("");
                    pushFilters({});
                  }}
                >
                  {t("catalog.resetFilters")}
                </Button>
              ) : capabilities.canWriteCatalog ? (
                <Button onClick={() => setCreateOpen(true)}>{t("catalog.createSku")}</Button>
              ) : undefined
            }
          />
        }
        columns={[
          {
            key: "thumbnail",
            header: "",
            renderCell: (row) => <MediaThumbnail src={row.thumbnailUrl} alt={row.name} size="sm" />,
          },
          {
            key: "skuCode",
            header: t("catalog.fields.skuCode"),
            renderCell: (row) => (
              <Link
                href={`/${locale}/w/${warehouseId}/catalog/${row.id}`}
                className="font-mono text-sm font-medium text-[var(--color-accent)] hover:underline"
              >
                {row.skuCode}
              </Link>
            ),
          },
          {
            key: "name",
            header: t("catalog.fields.name"),
            renderCell: (row) => (
              <div>
                <p className="font-medium text-[var(--color-ink)]">{row.name}</p>
                {row.barcode && (
                  <p className="font-mono text-xs text-[var(--color-ink-muted)]">{row.barcode}</p>
                )}
              </div>
            ),
          },
          {
            key: "category",
            header: t("catalog.fields.category"),
            renderCell: (row) => (
              <span className="text-sm text-[var(--color-ink-muted)]">
                {row.categoryName ?? t("catalog.fields.noCategory")}
              </span>
            ),
          },
          {
            key: "baseUom",
            header: t("catalog.fields.baseUom"),
            renderCell: (row) => (
              <span className="text-sm">{t(`catalog.uoms.${row.baseUom}`)}</span>
            ),
          },
          {
            key: "packagingCount",
            header: t("catalog.fields.multiplier"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.packagingCount}</span>,
          },
          {
            key: "status",
            header: t("staff.statusColumn"),
            renderCell: (row) => (
              <div className="flex flex-wrap gap-1">
                <StatusBadge variant={row.isActive ? "success" : "neutral"}>
                  {row.isActive ? t("catalog.status.active") : t("catalog.status.inactive")}
                </StatusBadge>
                {row.heldBatchCount > 0 && (
                  <StatusBadge variant="danger">{t("catalog.status.held")}</StatusBadge>
                )}
              </div>
            ),
          },
        ]}
        renderMobileCard={(row) => (
          <Link
            href={`/${locale}/w/${warehouseId}/catalog/${row.id}`}
            className="flex items-start gap-3 rounded-[var(--radius-md)] border border-slate-200 bg-[var(--color-surface)] p-3 dark:border-slate-700"
          >
            <MediaThumbnail src={row.thumbnailUrl} alt={row.name} size="md" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium text-[var(--color-accent)]">
                  {row.skuCode}
                </span>
                <StatusBadge variant={row.isActive ? "success" : "neutral"}>
                  {row.isActive ? t("catalog.status.active") : t("catalog.status.inactive")}
                </StatusBadge>
              </div>
              <p className="truncate font-medium text-[var(--color-ink)]">{row.name}</p>
              <p className="text-xs text-[var(--color-ink-muted)]">
                {row.categoryName ?? t("catalog.fields.noCategory")} ·{" "}
                {t(`catalog.uoms.${row.baseUom}`)} · {row.packagingCount}
              </p>
              {row.heldBatchCount > 0 && (
                <StatusBadge variant="danger">{t("catalog.status.held")}</StatusBadge>
              )}
            </div>
          </Link>
        )}
      />

      {hasNext && nextCursor && (
        <div className="flex justify-end">
          <Button
            variant="secondary"
            onClick={() => pushFilters({ ...activeFilters, after: nextCursor })}
          >
            {t("common.nextPage")}
          </Button>
        </div>
      )}

      <SkuFormDialog
        open={createOpen}
        mode="create"
        locale={locale}
        warehouseId={warehouseId}
        categories={categories}
        onOpenChange={setCreateOpen}
        onSuccess={() => {
          setToastMessage(t("catalog.notices.skuCreated"));
          router.refresh();
        }}
      />

      <CategoriesManagerDialog
        open={categoriesOpen}
        locale={locale}
        warehouseId={warehouseId}
        categories={categories}
        onOpenChange={setCategoriesOpen}
        onSuccess={(noticeKey) => {
          setToastMessage(t(noticeKey));
          router.refresh();
        }}
      />
    </div>
  );
}
