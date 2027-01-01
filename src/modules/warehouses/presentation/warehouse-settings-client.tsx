"use client";

import { Building2, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState, useTransition } from "react";
import {
  Button,
  ConfirmDialog,
  ErrorAlert,
  SettingsSectionCard,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import { FREE_TIER_QUOTAS, type OperationalRole } from "../domain";
import { CreateWarehouseDialog } from "./create-warehouse-dialog";
import { resolveSettingsPosture } from "./settings-posture";
import {
  deleteWarehouseInDangerZoneAction,
  leaveWarehouseAction,
  updateWarehouseMetadataAction,
} from "./staff-actions";
import type { ShellWarehouseOption } from "./workspace-shell-client";

export interface WarehouseSettingsClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly initialName: string;
  readonly initialAddress: string;
  readonly isOwner: boolean;
  readonly isSandbox?: boolean;
  readonly activeRole: OperationalRole;
  readonly accessibleWarehouses?: readonly ShellWarehouseOption[];
  readonly ownedCustomWarehouseCount?: number;
  readonly sandboxResetSlot?: ReactNode;
}

export function WarehouseSettingsClient({
  locale,
  warehouseId,
  initialName,
  initialAddress,
  isOwner,
  isSandbox = false,
  activeRole,
  accessibleWarehouses = [],
  ownedCustomWarehouseCount = 0,
  sandboxResetSlot,
}: WarehouseSettingsClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [address, setAddress] = useState(initialAddress);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [sandboxLaunchPending, setSandboxLaunchPending] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const posture = resolveSettingsPosture({ isOwner, activeRole });
  const existingSandbox = accessibleWarehouses.find((item) => item.isSandbox) ?? null;
  const customQuotaReached = ownedCustomWarehouseCount >= FREE_TIER_QUOTAS.maxOwnedCustomWarehouses;

  async function handleLaunchSandbox() {
    if (sandboxLaunchPending) {
      return;
    }
    setErrorKey(null);
    setSandboxLaunchPending(true);
    try {
      const response = await fetch("/api/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      if (response.status === 200 || response.status === 201) {
        const data = (await response.json()) as { readonly redirectPath?: string };
        router.push(data.redirectPath ?? `/${locale}`);
        router.refresh();
        return;
      }
      if (response.status === 401) {
        router.push(`/${locale}/sign-in`);
        return;
      }
      setErrorKey("errors.reasons.sandbox_provision_failed");
    } catch {
      setErrorKey("errors.INTERNAL_ERROR");
    } finally {
      setSandboxLaunchPending(false);
    }
  }

  function handleSaveMetadata(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setFieldErrors({});
    startTransition(async () => {
      const result = await updateWarehouseMetadataAction({
        locale,
        warehouseId,
        name,
        address,
      });
      if (!result.ok) {
        if (result.errorKey) {
          setErrorKey(result.errorKey);
        }
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        return;
      }
      setToastMessage(t("warehouseSettings.savedNotice"));
      router.refresh();
    });
  }

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
        {t("warehouseSettings.title")}
      </h1>

      {errorKey ? <ErrorAlert variant="error" message={t(errorKey)} /> : null}

      {/* Relocated Warehouse Switcher: unconditionally available for all 9 operational roles (AC-09) */}
      <SettingsSectionCard
        title={t("shell.warehouseSwitcher")}
        description={t("warehouseSettings.switcherDescription")}
        footerGuidance={
          customQuotaReached ? (
            <span data-custom-quota-reached="true">
              {t("warehouseSettings.customQuotaReachedHint")}
            </span>
          ) : undefined
        }
        footerAction={
          <div className="flex flex-wrap items-center gap-2">
            {existingSandbox ? (
              existingSandbox.id !== warehouseId ? (
                <Link
                  href={`/${locale}/w/${existingSandbox.id}/settings`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
                >
                  <Building2 className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                  <span>{t("sandbox.openExisting")}</span>
                </Link>
              ) : null
            ) : (
              <Button
                type="button"
                variant="secondary"
                pending={sandboxLaunchPending}
                pendingLabel={t("sandbox.launching")}
                onClick={() => {
                  void handleLaunchSandbox();
                }}
              >
                <Building2 className="h-4 w-4 shrink-0" />
                <span>{t("sandbox.launchCta")}</span>
              </Button>
            )}
            <Button type="button" variant="primary" onClick={() => setCreateDialogOpen(true)}>
              <Plus className="h-4 w-4 shrink-0" />
              <span>{t("shell.createWarehouseAction")}</span>
            </Button>
          </div>
        }
      >
        <div className="space-y-2">
          {accessibleWarehouses.map((item) => {
            const isCurrent = item.id === warehouseId;
            return (
              <Link
                key={item.id}
                href={`/${locale}/w/${item.id}/settings`}
                aria-current={isCurrent ? "page" : undefined}
                className={`flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-sm transition-colors motion-reduce:transition-none ${
                  isCurrent
                    ? "border-[var(--color-accent)] bg-[var(--color-nav-active-surface)] font-semibold text-[var(--color-nav-active-ink)]"
                    : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {isCurrent ? (
                    <StatusBadge variant="info">
                      {t("warehouseSettings.currentWarehouseBadge")}
                    </StatusBadge>
                  ) : null}
                  {item.isSandbox ? (
                    <StatusBadge variant="neutral">{t("sandbox.soloBadge")}</StatusBadge>
                  ) : null}
                  {item.isOwner ? (
                    <StatusBadge variant="neutral">{t("common.ownerBadge")}</StatusBadge>
                  ) : null}
                </span>
              </Link>
            );
          })}
        </div>
      </SettingsSectionCard>

      <form onSubmit={handleSaveMetadata} noValidate>
        <SettingsSectionCard
          title={t("warehouseSettings.metadataSection")}
          description={t("warehouseSettings.metadataDescription")}
          footerGuidance={
            posture.canEditMetadata
              ? t("warehouseSettings.metadataEditableHint")
              : t("warehouseSettings.metadataReadOnlyHint")
          }
          footerAction={
            posture.canEditMetadata ? (
              <Button type="submit" pending={isPending} pendingLabel={t("common.saving")}>
                {t("common.save")}
              </Button>
            ) : undefined
          }
        >
          <TextField
            label={t("onboarding.nameLabel")}
            value={name}
            disabled={!posture.canEditMetadata || isPending}
            onChange={(event) => setName(event.target.value)}
            error={fieldErrors.name?.[0] ? t(fieldErrors.name[0]) : undefined}
          />
          <TextField
            label={`${t("onboarding.addressLabel")} (${t("common.optional")})`}
            value={address}
            disabled={!posture.canEditMetadata || isPending}
            onChange={(event) => setAddress(event.target.value)}
            error={fieldErrors.address?.[0] ? t(fieldErrors.address[0]) : undefined}
          />
        </SettingsSectionCard>
      </form>

      {isOwner && isSandbox ? sandboxResetSlot : null}

      {posture.canLeaveWarehouse && !isSandbox ? (
        <SettingsSectionCard
          title={t("warehouseSettings.leaveSection")}
          description={t("warehouseSettings.leaveDescription")}
          footerAction={
            <Button type="button" variant="secondary" onClick={() => setLeaveDialogOpen(true)}>
              {t("warehouseSettings.leaveButton")}
            </Button>
          }
        >
          <span className="sr-only">{t("warehouseSettings.leaveDescription")}</span>
        </SettingsSectionCard>
      ) : null}

      {posture.canSeeDangerZone && !isSandbox ? (
        <SettingsSectionCard
          variant="danger"
          title={t("warehouseSettings.dangerZoneTitle")}
          description={t("warehouseSettings.dangerZoneDescription")}
          footerAction={
            <Button type="button" variant="danger" onClick={() => setDeleteDialogOpen(true)}>
              {t("warehouseSettings.deleteWarehouseButton")}
            </Button>
          }
        >
          <ErrorAlert variant="info" message={t("errors.reasons.warehouses_owner_cannot_leave")} />
          <ErrorAlert
            variant="error"
            message={t("errors.reasons.warehouses_danger_zone_warning")}
          />
        </SettingsSectionCard>
      ) : null}

      <ConfirmDialog
        open={leaveDialogOpen}
        onOpenChange={setLeaveDialogOpen}
        hideCancel
        title={t("warehouseSettings.leaveConfirmTitle")}
        description={t("warehouseSettings.leaveDescription")}
        confirmLabel={t("warehouseSettings.leaveButton")}
        cancelLabel={t("common.cancel")}
        confirmVariant="danger"
        pending={isPending}
        onConfirm={() => {
          startTransition(async () => {
            const result = await leaveWarehouseAction({ locale, warehouseId });
            if (result && !result.ok && result.errorKey) {
              setErrorKey(result.errorKey);
              setLeaveDialogOpen(false);
            }
          });
        }}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        hideCancel
        title={t("warehouseSettings.dangerZoneTitle")}
        description={t("errors.reasons.warehouses_danger_zone_warning")}
        requiredText={initialName}
        requiredTextLabel={t("warehouseSettings.deleteConfirmLabel")}
        confirmLabel={t("warehouseSettings.deleteWarehouseButton")}
        cancelLabel={t("common.cancel")}
        confirmVariant="danger"
        pending={isPending}
        onConfirm={(confirmationName) => {
          startTransition(async () => {
            const result = await deleteWarehouseInDangerZoneAction({
              locale,
              warehouseId,
              confirmationName,
            });
            if (result && !result.ok && result.errorKey) {
              setErrorKey(result.errorKey);
              setDeleteDialogOpen(false);
            }
          });
        }}
      />

      <CreateWarehouseDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        locale={locale}
        capReached={customQuotaReached}
      />

      <Toast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </div>
  );
}
