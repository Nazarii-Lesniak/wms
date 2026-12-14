"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { FormDialog, SelectField, TextAreaField } from "@/shared/ui";
import { BATCH_HOLD_REASON_CODES, BATCH_RELEASE_REASON_CODES } from "../domain";
import type { BatchDto, BatchHoldTransitionResult } from "../service";
import { placeBatchHoldAction, releaseBatchHoldAction } from "./actions";

export interface BatchHoldDialogProps {
  readonly open: boolean;
  readonly mode: "hold" | "release";
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batch: BatchDto | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSuccess: (result: BatchHoldTransitionResult) => void;
}

export function BatchHoldDialog({
  open,
  mode,
  locale,
  warehouseId,
  skuId,
  batch,
  onOpenChange,
  onSuccess,
}: BatchHoldDialogProps) {
  const t = useTranslations();

  const reasonOptions = mode === "hold" ? BATCH_HOLD_REASON_CODES : BATCH_RELEASE_REASON_CODES;
  const [reasonCode, setReasonCode] = useState<string>(reasonOptions[0]);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>({});

  useEffect(() => {
    if (!open) {
      return;
    }
    const defaultReasons = mode === "hold" ? BATCH_HOLD_REASON_CODES : BATCH_RELEASE_REASON_CODES;
    setReasonCode(defaultReasons[0]);
    setNote("");
    setErrorMessage(null);
    setFieldErrors({});
  }, [open, mode]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!batch) {
      return;
    }
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});

    const result =
      mode === "hold"
        ? await placeBatchHoldAction({
            locale,
            warehouseId,
            skuId,
            batchId: batch.id,
            reasonCode,
            note: note || null,
          })
        : await releaseBatchHoldAction({
            locale,
            warehouseId,
            skuId,
            batchId: batch.id,
            reasonCode,
            note: note || null,
          });

    setPending(false);
    if (!result.ok || !result.data) {
      if (result.errorKey) {
        setErrorMessage(t(result.errorKey, result.errorParams));
      }
      if (result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
      }
      return;
    }

    onSuccess(result.data);
    onOpenChange(false);
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "hold" ? t("catalog.placeHold") : t("catalog.liftHold")}
      description={batch ? `${t("catalog.fields.batchNumber")}: ${batch.batchNumber}` : undefined}
      errorMessage={errorMessage}
      cancelLabel={t("common.cancel")}
      submitLabel={mode === "hold" ? t("catalog.placeHold") : t("catalog.liftHold")}
      submitVariant={mode === "hold" ? "danger" : "primary"}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        <SelectField
          label={t("catalog.fields.reasonCode")}
          value={reasonCode}
          disabled={pending}
          options={reasonOptions.map((code) => ({
            value: code,
            label:
              mode === "hold"
                ? t(`catalog.holdReasons.${code}`)
                : t(`catalog.releaseReasons.${code}`),
          }))}
          error={fieldErrors.reasonCode?.[0] ?? fieldErrors.reason_code?.[0]}
          onChange={(event) => setReasonCode(event.target.value)}
        />

        <TextAreaField
          label={t("catalog.fields.holdNote")}
          value={note}
          maxLength={500}
          required={reasonCode === "other"}
          disabled={pending}
          error={fieldErrors.note?.[0]}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </FormDialog>
  );
}
