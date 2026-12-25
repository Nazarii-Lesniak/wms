"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState, useTransition } from "react";
import { FormDialog, SelectField, TextAreaField } from "@/shared/ui";
import {
  MANUAL_FREEZE_REASON_CODES,
  type ManualFreezeReasonCode,
  UNBLOCK_REASON_CODES,
  type UnblockReasonCode,
  type ZoneType,
} from "../domain";
import { softFreezeBinAction, type TopologyActionResult, unblockBinAction } from "./actions";
import { translateTopologyFieldError } from "./error-mapping";

export function getAvailableFreezeReasonCodes(): readonly ManualFreezeReasonCode[] {
  return MANUAL_FREEZE_REASON_CODES;
}

export function getAvailableUnblockReasonCodes(): readonly UnblockReasonCode[] {
  return UNBLOCK_REASON_CODES.filter((code) => code !== "cycle_count_cancelled");
}

export function validateSoftFreezeClientInput(reasonCode: string, note: string): string | null {
  if (!reasonCode) {
    return "topology.validation.reasonRequired";
  }
  if (reasonCode === "other" && note.trim().length === 0) {
    return "topology.validation.otherNoteRequired";
  }
  if (note.trim().length > 500) {
    return "topology.validation.noteMaxLength";
  }
  return null;
}

export interface SoftFreezeTarget {
  readonly mode: "freeze" | "unblock";
  readonly binId: string;
  readonly canonicalAddress: string;
}

export interface SoftFreezeDialogProps {
  readonly target: SoftFreezeTarget | null;
  readonly onClose: () => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly onSuccess: (payload: {
    readonly toastMessage: string;
    readonly readinessWarningZoneType?: ZoneType;
  }) => void;
}

export function SoftFreezeDialog({
  target,
  onClose,
  locale,
  warehouseId,
  onSuccess,
}: SoftFreezeDialogProps) {
  const t = useTranslations();
  const isFreeze = target?.mode !== "unblock";

  const [reasonCode, setReasonCode] = useState<string>(
    isFreeze
      ? (getAvailableFreezeReasonCodes()[0] ?? "damaged_rack_safety_hazard")
      : (getAvailableUnblockReasonCodes()[0] ?? "issue_resolved_repaired"),
  );
  const [note, setNote] = useState("");
  const [noteValidationKey, setNoteValidationKey] = useState<string | null>(null);
  const [actionResult, setActionResult] = useState<TopologyActionResult<unknown>>({ ok: true });
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (target) {
      setReasonCode(
        target.mode === "freeze"
          ? (getAvailableFreezeReasonCodes()[0] ?? "damaged_rack_safety_hazard")
          : (getAvailableUnblockReasonCodes()[0] ?? "issue_resolved_repaired"),
      );
      setNote("");
      setNoteValidationKey(null);
      setActionResult({ ok: true });
    }
  }, [target]);

  if (!target) {
    return (
      <FormDialog
        open={false}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) onClose();
        }}
        title=""
        cancelLabel={t("common.cancel")}
        submitLabel={t("common.confirm")}
        onSubmit={(event) => event.preventDefault()}
      >
        <div />
      </FormDialog>
    );
  }

  const options = isFreeze
    ? getAvailableFreezeReasonCodes().map((code) => ({
        value: code,
        label: t(`topology.freezeReasons.${code}`),
      }))
    : getAvailableUnblockReasonCodes().map((code) => ({
        value: code,
        label: t(`topology.unblockReasons.${code}`),
      }));

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;

    const clientErrorKey = validateSoftFreezeClientInput(reasonCode, note);
    if (clientErrorKey) {
      setNoteValidationKey(clientErrorKey);
      return;
    }
    setNoteValidationKey(null);

    startTransition(async () => {
      const result =
        target.mode === "freeze"
          ? await softFreezeBinAction({
              locale,
              warehouseId,
              binId: target.binId,
              reasonCode,
              note,
            })
          : await unblockBinAction({
              locale,
              warehouseId,
              binId: target.binId,
              reasonCode,
              note,
            });

      if (!result.ok) {
        setActionResult(result);
        return;
      }

      onClose();
      onSuccess({
        toastMessage: t(
          target.mode === "freeze" ? "topology.toasts.binFrozen" : "topology.toasts.binUnblocked",
        ),
        readinessWarningZoneType: result.readinessWarningZoneType,
      });
    });
  }

  const serverNoteError = actionResult.fieldErrors?.note?.[0];
  const resolvedNoteError = noteValidationKey
    ? t(noteValidationKey)
    : translateTopologyFieldError(t, serverNoteError);

  return (
    <FormDialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title={t(isFreeze ? "topology.freezeTitle" : "topology.unblockTitle")}
      description={target.canonicalAddress}
      errorMessage={
        actionResult.errorKey ? t(actionResult.errorKey, actionResult.errorParams) : null
      }
      cancelLabel={t("common.cancel")}
      submitLabel={t(isFreeze ? "topology.freezeCta" : "topology.unblockCta")}
      pendingLabel={t("common.saving")}
      pending={isPending}
      onSubmit={handleSubmit}
    >
      <SelectField
        label={t("topology.fields.reasonCode")}
        value={reasonCode}
        onChange={(event) => {
          setReasonCode(event.target.value);
          setNoteValidationKey(null);
        }}
        disabled={isPending}
        options={options}
        error={translateTopologyFieldError(t, actionResult.fieldErrors?.reasonCode?.[0])}
      />

      <TextAreaField
        label={t("topology.fields.note")}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
          if (noteValidationKey) setNoteValidationKey(null);
        }}
        maxLength={500}
        required={reasonCode === "other"}
        hint={reasonCode === "other" ? t("topology.hints.noteRequiredForOther") : undefined}
        error={resolvedNoteError}
        disabled={isPending}
      />
    </FormDialog>
  );
}
