"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button, ConfirmDialog, ErrorAlert, TextField } from "@/shared/ui";
import { createCustomWarehouseAction, type WarehouseActionState } from "./onboarding-actions";

export interface CreateWarehouseDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly capReached: boolean;
}

export function CreateWarehouseDialog({
  open,
  onOpenChange,
  locale,
  capReached,
}: CreateWarehouseDialogProps) {
  const t = useTranslations();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [timezone, setTimezone] = useState("Europe/Kyiv");
  const [state, setState] = useState<WarehouseActionState>({ ok: true });
  const [isPending, startTransition] = useTransition();

  function handleCreate() {
    startTransition(async () => {
      const result = await createCustomWarehouseAction({
        locale,
        name,
        address,
        timezone,
      });
      if (result) {
        setState(result);
      }
    });
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("onboarding.createDialogTitle")}
      confirmLabel={t("onboarding.createWarehouseCta")}
      cancelLabel={t("common.cancel")}
      pending={isPending}
      onConfirm={capReached ? undefined : handleCreate}
    >
      {capReached ? (
        <div className="space-y-4">
          <ErrorAlert
            variant="warning"
            message={t("errors.reasons.warehouses_owned_warehouse_quota_reached")}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {t("common.close")}
            </Button>
            <Link
              href={`/${locale}/account`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
            >
              {t("onboarding.viewPlans")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {state.errorKey ? <ErrorAlert variant="error" message={t(state.errorKey)} /> : null}
          <TextField
            label={t("onboarding.nameLabel")}
            placeholder={t("onboarding.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={state.fieldErrors?.name?.[0] ? t(state.fieldErrors.name[0]) : undefined}
          />
          <TextField
            label={`${t("onboarding.addressLabel")} (${t("common.optional")})`}
            placeholder={t("onboarding.addressPlaceholder")}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            error={state.fieldErrors?.address?.[0] ? t(state.fieldErrors.address[0]) : undefined}
          />
          <TextField
            label={t("onboarding.timezoneLabel")}
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            error={state.fieldErrors?.timezone?.[0] ? t("errors.VALIDATION_ERROR") : undefined}
          />
        </div>
      )}
    </ConfirmDialog>
  );
}
