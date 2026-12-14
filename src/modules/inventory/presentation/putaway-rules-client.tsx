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
  const after = first("after")?.trim() || undefined;

  return { ruleKind, isActive, after };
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
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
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
  hasNext,
  nextCursor,
}: PutawayRulesClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<PutawayRuleDirectoryItem | null>(null);
  const [lifecycleState, setLifecycleState] = useState<{
    readonly rule: PutawayRuleDirectoryItem;
    readonly mode: PutawayLifecycleMode;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  function pushFilters(next: Omit<PutawayRuleListFilters, "limit">) {
    const params = new URLSearchParams();
    if (next.ruleKind) params.set("rule_kind", next.ruleKind);
    if (next.isActive !== undefined) params.set("is_active", String(next.isActive));
    if (next.after) params.set("after", next.after);
    const qs = params.toString();
    router.push(`/${locale}/w/${warehouseId}/inventory/putaway-rules${qs ? `?${qs}` : ""}`);
  }

  function handleActionSuccess(message: string) {
    setToastMessage(message);
    router.refresh();
  }

  const activeFilterCount =
    (activeFilters.ruleKind ? 1 : 0) + (activeFilters.isActive !== undefined ? 1 : 0);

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
        searchValue=""
        searchPlaceholder={t("inventory.fields.search")}
        searchAriaLabel={t("inventory.fields.search")}
        onSearchChange={() => undefined}
        filtersLabel={t("inventory.actions.applyFilters")}
        closeFiltersLabel={t("inventory.actions.applyFilters")}
        activeFilterCount={activeFilterCount}
        resetLabel={t("inventory.actions.resetFilters")}
        onReset={() => pushFilters({})}
        filters={
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label={t("inventory.fields.ruleKind")}
              value={activeFilters.ruleKind ?? ""}
              onChange={(e) =>
                pushFilters({
                  ...activeFilters,
                  ruleKind: (e.target.value || undefined) as PutawayRuleKind | undefined,
                  after: undefined,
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
                })
              }
              placeholderOption={t("inventory.statusLabels.all")}
              options={[
                { value: "true", label: t("inventory.statusLabels.active") },
                { value: "false", label: t("inventory.statusLabels.inactive") },
              ]}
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
            renderCell: (row) =>
              row.staticBinCanonicalAddress ??
              row.targetZoneCode ??
              (row.minTierLevel || row.maxTierLevel
                ? `Tier ${row.minTierLevel ?? 1}..${row.maxTierLevel ?? 99}`
                : "Storage"),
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
              {row.staticBinCanonicalAddress ?? row.targetZoneCode ?? "Storage"} ·{" "}
              {row.skuCode ?? row.skuCategoryName ?? "—"}
            </div>
            {canManageRules ? (
              <div className="flex flex-wrap gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setEditingRule(row)}>
                  {t("inventory.actions.editPutawayRule")}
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
