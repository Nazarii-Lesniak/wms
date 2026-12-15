"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { isValidUuid } from "@/shared/ids";
import {
  Button,
  DataTable,
  EmptyState,
  FilterBar,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import type { PutawayRuleKind } from "../domain";
import type { PutawayRuleDirectoryItem, PutawayRuleListFilters } from "../service";
import { PutawayRuleFormDialog } from "./putaway-rule-form-dialog";
import {
  type PutawayLifecycleMode,
  PutawayRuleLifecycleDialog,
} from "./putaway-rule-lifecycle-dialog";
import type { InventorySelectItem } from "./types";

export function parsePutawayRulesSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Omit<PutawayRuleListFilters, "limit"> {
  const first = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  };

  const rawKind = first("rule_kind");
  const ruleKind: PutawayRuleKind | undefined =
    rawKind === "static_bin" || rawKind === "dynamic" ? rawKind : undefined;
  const rawActive = first("is_active");
  const isActive = rawActive === "true" ? true : rawActive === "false" ? false : undefined;
  const rawSkuId = first("sku_id")?.trim();
  const skuId = rawSkuId && isValidUuid(rawSkuId) ? rawSkuId : undefined;
  const rawCategoryId = first("sku_category_id")?.trim();
  const skuCategoryId = rawCategoryId && isValidUuid(rawCategoryId) ? rawCategoryId : undefined;
  const rawStaticBinId = first("static_bin_id")?.trim();
  const staticBinId = rawStaticBinId && isValidUuid(rawStaticBinId) ? rawStaticBinId : undefined;
  const search = first("search")?.trim() || undefined;
  const after = first("after")?.trim() || undefined;
  const before = !after ? first("before")?.trim() || undefined : undefined;

  return { ruleKind, isActive, skuId, skuCategoryId, staticBinId, search, after, before };
}

export interface PutawayRulesClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly rules: readonly PutawayRuleDirectoryItem[];
  readonly canManageRules: boolean;
  readonly staticBins: readonly InventorySelectItem[];
  readonly skus: readonly InventorySelectItem[];
  readonly categories: readonly InventorySelectItem[];
  readonly storageZones: readonly InventorySelectItem[];
  readonly activeFilters: Omit<PutawayRuleListFilters, "limit">;
  readonly initialToastMessage?: string | null;
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
  readonly hasPrev: boolean;
  readonly prevCursor: string | null;
}

export function PutawayRulesClient({
  locale,
  warehouseId,
  rules,
  canManageRules,
  staticBins,
  skus,
  categories,
  storageZones,
  activeFilters,
  initialToastMessage = null,
  hasNext,
  nextCursor,
  hasPrev,
  prevCursor,
}: PutawayRulesClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState(activeFilters.search ?? "");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<PutawayRuleDirectoryItem | null>(null);
  const [lifecycleState, setLifecycleState] = useState<{
    readonly rule: PutawayRuleDirectoryItem;
    readonly mode: PutawayLifecycleMode;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(initialToastMessage);

  function pushFilters(next: Omit<PutawayRuleListFilters, "limit">) {
    const params = new URLSearchParams();
    if (next.ruleKind) params.set("rule_kind", next.ruleKind);
    if (next.isActive !== undefined) params.set("is_active", String(next.isActive));
    if (next.skuId) params.set("sku_id", next.skuId);
    if (next.skuCategoryId) params.set("sku_category_id", next.skuCategoryId);
    if (next.staticBinId) params.set("static_bin_id", next.staticBinId);
    if (next.search && next.search.trim().length > 0) params.set("search", next.search.trim());
    if (next.after) params.set("after", next.after);
    if (next.before) params.set("before", next.before);
    const queryString = params.toString();
    router.push(
      `/${locale}/w/${warehouseId}/inventory/putaway-rules${queryString ? `?${queryString}` : ""}`,
    );
  }

  function handleActionSuccess(message: string) {
    setToastMessage(message);
    router.refresh();
  }

  function formatRuleTarget(row: PutawayRuleDirectoryItem): string {
    if (row.staticBinCanonicalAddress) return row.staticBinCanonicalAddress;
    if (row.targetZoneCode) return row.targetZoneCode;
    if (row.minTierLevel || row.maxTierLevel) {
      return t("inventory.fields.tierLabel", {
        min: row.minTierLevel ?? 1,
        max: row.maxTierLevel ?? 99,
      });
    }
    return t("inventory.fields.storageScope");
  }

  function formatMixingLabel(row: PutawayRuleDirectoryItem): string {
    const skuLabel = row.allowMixedSku
      ? t("inventory.mixingLabels.skuYes")
      : t("inventory.mixingLabels.skuNo");
    const batchLabel = row.allowMixedBatch
      ? t("inventory.mixingLabels.batchYes")
      : t("inventory.mixingLabels.batchNo");
    return `${skuLabel} · ${batchLabel}`;
  }

  const activeFilterCount =
    (activeFilters.ruleKind ? 1 : 0) +
    (activeFilters.isActive !== undefined ? 1 : 0) +
    (activeFilters.skuId ? 1 : 0) +
    (activeFilters.skuCategoryId ? 1 : 0) +
    (activeFilters.staticBinId ? 1 : 0) +
    (activeFilters.search ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("inventory.pages.putawayRulesTitle")}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {t("inventory.pages.putawayRulesSubtitle")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/${locale}/w/${warehouseId}/inventory`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("inventory.actions.viewStock")}
          </Link>
          {canManageRules ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              {t("inventory.actions.createPutawayRule")}
            </Button>
          ) : null}
        </div>
      </div>

      <FilterBar
        searchValue={searchInput}
        searchPlaceholder={t("inventory.fields.searchRules")}
        searchAriaLabel={t("inventory.fields.searchRules")}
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
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              label={t("inventory.fields.ruleKind")}
              value={activeFilters.ruleKind ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  ruleKind: (e.target.value || undefined) as PutawayRuleKind | undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={[
                { value: "static_bin", label: t("inventory.ruleKinds.static_bin") },
                { value: "dynamic", label: t("inventory.ruleKinds.dynamic") },
              ]}
            />
            <SelectField
              label={t("inventory.fields.status")}
              value={activeFilters.isActive === undefined ? "" : String(activeFilters.isActive)}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  isActive: e.target.value === "" ? undefined : e.target.value === "true",
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={[
                { value: "true", label: t("inventory.statusLabels.active") },
                { value: "false", label: t("inventory.statusLabels.inactive") },
              ]}
            />
            <SelectField
              label={t("inventory.fields.sku")}
              value={activeFilters.skuId ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  skuId: e.target.value || undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={skus.map((s) => ({ value: s.id, label: s.label }))}
            />
            <SelectField
              label={t("inventory.fields.skuCategory")}
              value={activeFilters.skuCategoryId ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  skuCategoryId: e.target.value || undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={categories.map((c) => ({ value: c.id, label: c.label }))}
            />
            <SelectField
              label={t("inventory.fields.staticBin")}
              value={activeFilters.staticBinId ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  staticBinId: e.target.value || undefined,
                  after: undefined,
                  before: undefined,
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={staticBins.map((b) => ({ value: b.id, label: b.label }))}
            />
          </div>
        }
      />

      <DataTable<PutawayRuleDirectoryItem>
        rows={rules}
        getRowKey={(row) => row.id}
        columns={[
          {
            key: "priority",
            header: t("inventory.fields.priorityRank"),
            align: "right",
            renderCell: (row) => <span className="font-mono tabular-nums">{row.priorityRank}</span>,
          },
          {
            key: "kind",
            header: t("inventory.fields.ruleKind"),
            renderCell: (row) => t(`inventory.ruleKinds.${row.ruleKind}`),
          },
          {
            key: "scope",
            header: t("inventory.fields.sku"),
            renderCell: (row) =>
              row.skuCode ? `${row.skuCode} — ${row.skuName ?? ""}` : (row.skuCategoryName ?? "—"),
          },
          {
            key: "target",
            header: t("inventory.fields.bin"),
            renderCell: (row) => formatRuleTarget(row),
          },
          {
            key: "mixing",
            header: t("inventory.fields.mixing"),
            renderCell: (row) => <span className="text-xs">{formatMixingLabel(row)}</span>,
          },
          {
            key: "status",
            header: t("inventory.fields.status"),
            renderCell: (row) => (
              <StatusBadge variant={row.isActive ? "success" : "neutral"}>
                {row.isActive
                  ? t("inventory.statusLabels.active")
                  : t("inventory.statusLabels.inactive")}
              </StatusBadge>
            ),
          },
          {
            key: "actions",
            header: "",
            align: "right",
            renderCell: (row) =>
              canManageRules ? (
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setEditingRule(row)}>
                    {t("inventory.actions.editPutawayRule")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      setLifecycleState({
                        rule: row,
                        mode: row.isActive ? "deactivate" : "reactivate",
                      })
                    }
                  >
                    {row.isActive
                      ? t("inventory.actions.deactivateRule")
                      : t("inventory.actions.reactivateRule")}
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => setLifecycleState({ rule: row, mode: "delete" })}
                  >
                    {t("inventory.actions.deleteRule")}
                  </Button>
                </div>
              ) : null,
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[var(--color-ink)]">
                #{row.priorityRank} · {t(`inventory.ruleKinds.${row.ruleKind}`)}
              </span>
              <StatusBadge variant={row.isActive ? "success" : "neutral"}>
                {row.isActive
                  ? t("inventory.statusLabels.active")
                  : t("inventory.statusLabels.inactive")}
              </StatusBadge>
            </div>
            <div className="text-sm text-[var(--color-ink-muted)]">
              {formatRuleTarget(row)} · {row.skuCode ?? row.skuCategoryName ?? "—"}
            </div>
            <div className="text-xs text-[var(--color-ink-muted)]">{formatMixingLabel(row)}</div>
            {canManageRules ? (
              <div className="flex flex-wrap gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setEditingRule(row)}>
                  {t("inventory.actions.editPutawayRule")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setLifecycleState({
                      rule: row,
                      mode: row.isActive ? "deactivate" : "reactivate",
                    })
                  }
                >
                  {row.isActive
                    ? t("inventory.actions.deactivateRule")
                    : t("inventory.actions.reactivateRule")}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => setLifecycleState({ rule: row, mode: "delete" })}
                >
                  {t("inventory.actions.deleteRule")}
                </Button>
              </div>
            ) : null}
          </div>
        )}
        emptyState={
          <EmptyState
            title={t("inventory.emptyStates.rulesTitle")}
            description={t("inventory.emptyStates.rulesDescription")}
            action={
              activeFilterCount > 0 ? (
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
              ) : canManageRules ? (
                <Button type="button" onClick={() => setCreateOpen(true)}>
                  {t("inventory.actions.createPutawayRule")}
                </Button>
              ) : undefined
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

      {createOpen ? (
        <PutawayRuleFormDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          locale={locale}
          warehouseId={warehouseId}
          staticBins={staticBins}
          skus={skus}
          categories={categories}
          storageZones={storageZones}
          onSuccess={handleActionSuccess}
        />
      ) : null}

      {editingRule ? (
        <PutawayRuleFormDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setEditingRule(null);
          }}
          locale={locale}
          warehouseId={warehouseId}
          rule={editingRule}
          staticBins={staticBins}
          skus={skus}
          categories={categories}
          storageZones={storageZones}
          onSuccess={handleActionSuccess}
        />
      ) : null}

      {lifecycleState ? (
        <PutawayRuleLifecycleDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setLifecycleState(null);
          }}
          locale={locale}
          warehouseId={warehouseId}
          rule={lifecycleState.rule}
          mode={lifecycleState.mode}
          onSwitchToDeactivate={() =>
            setLifecycleState((prev) => (prev ? { ...prev, mode: "deactivate" } : null))
          }
          onSuccess={handleActionSuccess}
        />
      ) : null}

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
