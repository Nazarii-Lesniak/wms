"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState, useTransition } from "react";
import { Button, ConfirmDialog, ErrorAlert, TextField, Toast } from "@/shared/ui";
import type { OperationalRole } from "../domain";
import { resolveSettingsPosture } from "./settings-posture";
import {
  deleteWarehouseInDangerZoneAction,
  leaveWarehouseAction,
  updateWarehouseMetadataAction,
} from "./staff-actions";

export interface WarehouseSettingsClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly initialName: string;
  readonly initialAddress: string;
  readonly initialTimezone: string;
  readonly isOwner: boolean;
  readonly isSandbox?: boolean;
  readonly activeRole: OperationalRole;
  readonly sandboxResetSlot?: ReactNode;
}

export function WarehouseSettingsClient({
  locale,
  warehouseId,
  initialName,
  initialAddress,
  initialTimezone,
  isOwner,
  isSandbox = false,
  activeRole,
  sandboxResetSlot,
}: WarehouseSettingsClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [address, setAddress] = useState(initialAddress);
  const [timezone, setTimezone] = useState(initialTimezone);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const posture = resolveSettingsPosture({ isOwner, activeRole });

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
        timezone,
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
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
        {t("warehouseSettings.title")}
      </h1>

      {errorKey ? <ErrorAlert variant="error" message={t(errorKey)} /> : null}

      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("warehouseSettings.metadataSection")}
        </h2>
        <form onSubmit={handleSaveMetadata} className="space-y-4" noValidate>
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
          <TextField
            label={t("onboarding.timezoneLabel")}
            value={timezone}
            disabled={!posture.canEditMetadata || isPending}
            onChange={(event) => setTimezone(event.target.value)}
            error={fieldErrors.timezone?.[0] ? t("errors.VALIDATION_ERROR") : undefined}
          />
          {posture.canEditMetadata ? (
            <Button type="submit" pending={isPending} pendingLabel={t("common.saving")}>
              {t("common.save")}
            </Button>
          ) : null}
        </form>
      </section>

      {isOwner && isSandbox ? sandboxResetSlot : null}

      {posture.canLeaveWarehouse && !isSandbox ? (
        <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("warehouseSettings.leaveSection")}
          </h2>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {t("warehouseSettings.leaveDescription")}
          </p>
          <Button variant="secondary" onClick={() => setLeaveDialogOpen(true)}>
            {t("warehouseSettings.leaveButton")}
          </Button>
        </section>
      ) : null}

      {posture.canSeeDangerZone ? (
        <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-surface)]/40 p-5">
          <h2 className="text-base font-semibold text-[var(--color-danger)]">
            {t("warehouseSettings.dangerZoneTitle")}
          </h2>
          <ErrorAlert variant="info" message={t("errors.reasons.warehouses_owner_cannot_leave")} />
          <ErrorAlert
            variant="error"
            message={t("errors.reasons.warehouses_danger_zone_warning")}
          />
          <Button variant="danger" onClick={() => setDeleteDialogOpen(true)}>
            {t("warehouseSettings.deleteWarehouseButton")}
          </Button>
        </section>
      ) : null}

      <ConfirmDialog
        open={leaveDialogOpen}
        onOpenChange={setLeaveDialogOpen}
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

      <Toast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </div>
  );
}
