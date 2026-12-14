"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorAlert,
  FilterBar,
  SelectField,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import { type CatalogCapabilities, PARTNER_ROLE_TYPES, type PartnerRoleType } from "../domain";
import type { PartnerDto } from "../service";
import { deactivatePartnerAction, deletePartnerAction, reactivatePartnerAction } from "./actions";
import { PartnerFormDialog } from "./partner-form-dialog";

export interface PartnersFiltersState {
  readonly roleType?: PartnerRoleType;
  readonly isActive?: boolean;
  readonly search?: string;
  readonly after?: string;
}

export function parsePartnersSearchParams(raw: Record<string, string | string[] | undefined>): {
  readonly filters: PartnersFiltersState;
} {
  const firstValue = (key: string): string | undefined => {
    const val = raw[key];
    return typeof val === "string" ? val : Array.isArray(val) ? val[0] : undefined;
  };

  const rawRole = firstValue("role_type");
  const roleType = (PARTNER_ROLE_TYPES as readonly string[]).includes(rawRole ?? "")
    ? (rawRole as PartnerRoleType)
    : undefined;

  const rawActive = firstValue("is_active");
  const isActive = rawActive === "true" ? true : rawActive === "false" ? false : undefined;

  const search = firstValue("search")?.trim() || undefined;
  const after = firstValue("after")?.trim() || undefined;

  return {
    filters: { roleType, isActive, search, after },
  };
}

export interface PartnersClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly partners: readonly PartnerDto[];
  readonly capabilities: CatalogCapabilities;
  readonly activeFilters: PartnersFiltersState;
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
}

export function PartnersClient({
  locale,
  warehouseId,
  partners,
  capabilities,
  activeFilters,
  hasNext,
  nextCursor,
}: PartnersClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState(activeFilters.search ?? "");
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingPartner, setEditingPartner] = useState<PartnerDto | null>(null);

  const [confirmTarget, setConfirmTarget] = useState<{
    readonly partner: PartnerDto;
    readonly action: "deactivate" | "reactivate" | "delete";
  } | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  function pushFilters(next: PartnersFiltersState) {
    const params = new URLSearchParams();
    if (next.roleType) {
      params.set("role_type", next.roleType);
    }
    if (next.isActive !== undefined) {
      params.set("is_active", String(next.isActive));
    }
    if (next.search && next.search.trim().length > 0) {
      params.set("search", next.search.trim());
    }
    if (next.after) {
      params.set("after", next.after);
    }
    const queryString = params.toString();
    router.push(`/${locale}/w/${warehouseId}/partners${queryString ? `?${queryString}` : ""}`);
  }

  async function handleConfirmAction() {
    if (!confirmTarget) {
      return;
    }
    setConfirmPending(true);
    setConfirmError(null);

    const { partner, action } = confirmTarget;
    const result =
      action === "deactivate"
        ? await deactivatePartnerAction({ locale, warehouseId, partnerId: partner.id })
        : action === "reactivate"
          ? await reactivatePartnerAction({ locale, warehouseId, partnerId: partner.id })
          : await deletePartnerAction({ locale, warehouseId, partnerId: partner.id });

    setConfirmPending(false);
    if (!result.ok) {
      setConfirmError(
        result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
      );
      return;
    }

    setConfirmTarget(null);
    setToastMessage(
      action === "deactivate"
        ? t("partners.notices.partnerDeactivated")
        : action === "reactivate"
          ? t("partners.notices.partnerReactivated")
          : t("partners.notices.partnerDeleted"),
    );
    router.refresh();
  }

  const activeFilterCount = [
    activeFilters.roleType ? 1 : 0,
    activeFilters.isActive !== undefined ? 1 : 0,
    activeFilters.search ? 1 : 0,
  ].reduce((sum, item) => sum + item, 0);

  return (
    <div className="space-y-4">
      {toastMessage && (
        <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-[var(--color-ink)]">{t("partners.title")}</h1>
        {capabilities.canWriteCatalog && (
          <Button
            onClick={() => {
              setFormMode("create");
              setEditingPartner(null);
              setFormOpen(true);
            }}
          >
            {t("partners.createPartner")}
          </Button>
        )}
      </div>

      <FilterBar
        searchValue={searchInput}
        searchPlaceholder={t("partners.searchPlaceholder")}
        searchAriaLabel={t("partners.searchPlaceholder")}
        onSearchChange={(next) => {
          setSearchInput(next);
          pushFilters({ ...activeFilters, search: next || undefined, after: undefined });
        }}
        filtersLabel={t("partners.filters.allRoles")}
        activeFilterCount={activeFilterCount}
        resetLabel={t("catalog.resetFilters")}
        onReset={() => {
          setSearchInput("");
          pushFilters({});
        }}
        filters={
          <div className="flex flex-wrap items-center gap-3">
            <SelectField
              label={t("partners.fields.roleType")}
              value={activeFilters.roleType ?? ""}
              options={[
                { value: "", label: t("partners.filters.allRoles") },
                ...PARTNER_ROLE_TYPES.map((role) => ({
                  value: role,
                  label: t(`partners.roles.${role}`),
                })),
              ]}
              onChange={(event) =>
                pushFilters({
                  ...activeFilters,
                  roleType: (event.target.value as PartnerRoleType) || undefined,
                  after: undefined,
                })
              }
            />
            <SelectField
              label={t("staff.statusColumn")}
              value={activeFilters.isActive === undefined ? "" : String(activeFilters.isActive)}
              options={[
                { value: "", label: t("partners.filters.allStatuses") },
                { value: "true", label: t("partners.filters.activeOnly") },
                { value: "false", label: t("partners.filters.inactiveOnly") },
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
          </div>
        }
      />

      <DataTable
        rows={partners}
        getRowKey={(row) => row.id}
        emptyState={
          <EmptyState
            title={t("partners.emptyTitle")}
            description={t("partners.emptyDescription")}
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
                <Button
                  onClick={() => {
                    setFormMode("create");
                    setEditingPartner(null);
                    setFormOpen(true);
                  }}
                >
                  {t("partners.createPartner")}
                </Button>
              ) : undefined
            }
          />
        }
        columns={[
          {
            key: "partnerCode",
            header: t("partners.fields.partnerCode"),
            renderCell: (row) => <span className="font-mono text-sm">{row.partnerCode}</span>,
          },
          {
            key: "name",
            header: t("partners.fields.name"),
            renderCell: (row) => <span className="font-medium">{row.name}</span>,
          },
          {
            key: "roleType",
            header: t("partners.fields.roleType"),
            renderCell: (row) => (
              <StatusBadge variant="info">{t(`partners.roles.${row.roleType}`)}</StatusBadge>
            ),
          },
          {
            key: "status",
            header: t("staff.statusColumn"),
            renderCell: (row) => (
              <StatusBadge variant={row.isActive ? "success" : "neutral"}>
                {row.isActive ? t("catalog.status.active") : t("catalog.status.inactive")}
              </StatusBadge>
            ),
          },
          {
            key: "contact",
            header: t("partners.fields.contactName"),
            renderCell: (row) => (
              <div className="text-xs text-[var(--color-ink-muted)]">
                {[row.contactName, row.workEmail, row.businessPhone].filter(Boolean).join(" · ") ||
                  "—"}
              </div>
            ),
          },
          {
            key: "actions",
            header: "",
            align: "right",
            renderCell: (row) =>
              capabilities.canWriteCatalog ? (
                <div className="flex flex-wrap justify-end gap-1.5">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setFormMode("edit");
                      setEditingPartner(row);
                      setFormOpen(true);
                    }}
                  >
                    {t("partners.editPartner")}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setConfirmError(null);
                      setConfirmTarget({
                        partner: row,
                        action: row.isActive ? "deactivate" : "reactivate",
                      });
                    }}
                  >
                    {row.isActive ? t("catalog.deactivate") : t("catalog.reactivate")}
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => {
                      setConfirmError(null);
                      setConfirmTarget({ partner: row, action: "delete" });
                    }}
                  >
                    {t("catalog.deletePermanently")}
                  </Button>
                </div>
              ) : null,
          },
        ]}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-slate-200 bg-[var(--color-surface)] p-3 dark:border-slate-700">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-xs text-[var(--color-ink-muted)]">{row.partnerCode}</p>
                <p className="font-medium text-[var(--color-ink)]">{row.name}</p>
              </div>
              <StatusBadge variant={row.isActive ? "success" : "neutral"}>
                {row.isActive ? t("catalog.status.active") : t("catalog.status.inactive")}
              </StatusBadge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge variant="info">{t(`partners.roles.${row.roleType}`)}</StatusBadge>
              {(row.contactName || row.workEmail || row.businessPhone) && (
                <span className="text-xs text-[var(--color-ink-muted)]">
                  {[row.contactName, row.workEmail, row.businessPhone].filter(Boolean).join(" · ")}
                </span>
              )}
            </div>
            {capabilities.canWriteCatalog && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setFormMode("edit");
                    setEditingPartner(row);
                    setFormOpen(true);
                  }}
                >
                  {t("partners.editPartner")}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setConfirmError(null);
                    setConfirmTarget({
                      partner: row,
                      action: row.isActive ? "deactivate" : "reactivate",
                    });
                  }}
                >
                  {row.isActive ? t("catalog.deactivate") : t("catalog.reactivate")}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    setConfirmError(null);
                    setConfirmTarget({ partner: row, action: "delete" });
                  }}
                >
                  {t("catalog.deletePermanently")}
                </Button>
              </div>
            )}
          </div>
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

      <PartnerFormDialog
        open={formOpen}
        mode={formMode}
        locale={locale}
        warehouseId={warehouseId}
        partner={editingPartner}
        onOpenChange={setFormOpen}
        onSuccess={() => {
          setToastMessage(
            formMode === "create"
              ? t("partners.notices.partnerCreated")
              : t("partners.notices.partnerUpdated"),
          );
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmTarget(null);
          }
        }}
        title={
          confirmTarget
            ? `${confirmTarget.partner.partnerCode} — ${confirmTarget.partner.name}`
            : ""
        }
        confirmLabel={
          confirmTarget?.action === "delete"
            ? t("catalog.deletePermanently")
            : confirmTarget?.action === "deactivate"
              ? t("catalog.deactivate")
              : t("catalog.reactivate")
        }
        cancelLabel={t("common.cancel")}
        confirmVariant={confirmTarget?.action === "delete" ? "danger" : "primary"}
        pending={confirmPending}
        onConfirm={handleConfirmAction}
      >
        {confirmError && <ErrorAlert variant="error" message={confirmError} />}
      </ConfirmDialog>
    </div>
  );
}
