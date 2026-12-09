"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState, useTransition } from "react";
import { ErrorAlert, FormDialog, SelectField, TextField } from "@/shared/ui";
import { ZONE_TYPES } from "../domain";
import type { ZoneSummaryDto } from "../service";
import { createZoneAction, type TopologyActionResult, updateZoneAction } from "./actions";

export function isPopulatedZoneLocked(zone: ZoneSummaryDto | null): boolean {
  return zone !== null && zone.totalBinCount > 0;
}

export interface ZoneFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly zone: ZoneSummaryDto | null;
  readonly onSuccess: (toastMessage: string) => void;
  readonly initialActionResult?: TopologyActionResult<unknown>;
}

export function ZoneFormDialog({
  open,
  onOpenChange,
  locale,
  warehouseId,
  zone,
  onSuccess,
  initialActionResult,
}: ZoneFormDialogProps) {
  const t = useTranslations();
  const isEdit = zone !== null;
  const populatedLocked = isPopulatedZoneLocked(zone);

  const [code, setCode] = useState(zone?.code ?? "");
  const [displayName, setDisplayName] = useState(zone?.displayName ?? "");
  const [zoneType, setZoneType] = useState<string>(zone?.zoneType ?? "storage");
  const [actionResult, setActionResult] = useState<TopologyActionResult<unknown>>(
    initialActionResult ?? { ok: true },
  );
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (open) {
      setCode(zone?.code ?? "");
      setDisplayName(zone?.displayName ?? "");
      setZoneType(zone?.zoneType ?? "storage");
      setActionResult({ ok: true });
    }
  }, [open, zone]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = isEdit
        ? await updateZoneAction({
            locale,
            warehouseId,
            zoneId: zone.id,
            code: populatedLocked ? undefined : code,
            displayName,
            zoneType: populatedLocked ? undefined : zoneType,
          })
        : await createZoneAction({
            locale,
            warehouseId,
            code,
            displayName,
            zoneType,
          });

      if (!result.ok) {
        setActionResult(result);
        return;
      }

      onOpenChange(false);
      onSuccess(t(isEdit ? "topology.toasts.zoneUpdated" : "topology.toasts.zoneCreated"));
    });
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t(isEdit ? "topology.editZoneTitle" : "topology.createZoneTitle")}
      errorMessage={
        actionResult.errorKey ? t(actionResult.errorKey, actionResult.errorParams) : null
      }
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={isPending}
      onSubmit={handleSubmit}
    >
      {populatedLocked ? (
        <ErrorAlert variant="info" message={t("topology.hints.populatedZoneLocked")} />
      ) : null}

      <TextField
        label={t("topology.fields.zoneCode")}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        disabled={populatedLocked || isPending}
        maxLength={8}
        placeholder="STG"
        error={
          actionResult.fieldErrors?.code?.[0] ? t(actionResult.fieldErrors.code[0]) : undefined
        }
      />

      <SelectField
        label={t("topology.fields.zoneType")}
        value={zoneType}
        onChange={(event) => setZoneType(event.target.value)}
        disabled={populatedLocked || isPending}
        options={ZONE_TYPES.map((typeValue) => ({
          value: typeValue,
          label: t(`topology.zoneTypes.${typeValue}`),
        }))}
        error={
          actionResult.fieldErrors?.zoneType?.[0]
            ? t(actionResult.fieldErrors.zoneType[0])
            : undefined
        }
      />

      <TextField
        label={t("topology.fields.zoneDisplayName")}
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        disabled={isPending}
        maxLength={80}
        placeholder={t("topology.placeholders.zoneDisplayName")}
        error={
          actionResult.fieldErrors?.displayName?.[0]
            ? t(actionResult.fieldErrors.displayName[0])
            : undefined
        }
      />
    </FormDialog>
  );
}
