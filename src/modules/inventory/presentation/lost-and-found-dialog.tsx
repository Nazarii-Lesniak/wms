"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { FormDialog, SelectField, TextAreaField, TextField } from "@/shared/ui";
import { QUALITY_STATUSES, type QualityStatus, REASON_CODES, type ReasonCode } from "../domain";
import { createLostAndFoundAdjustmentAction } from "./actions";
import type { InventorySelectItem } from "./types";

export interface LostAndFoundDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly bins: readonly InventorySelectItem[];
  readonly skus: readonly InventorySelectItem[];
  readonly batches: readonly InventorySelectItem[];
  readonly initialError?: string | null;
  readonly initialFieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly onSuccess: (message: string) => void;
}

export function LostAndFoundDialog({
  open,
  onOpenChange,
  locale,
  warehouseId,
  bins,
  skus,
  batches,
  initialError = null,
  initialFieldErrors = {},
  onSuccess,
}: LostAndFoundDialogProps) {
  const t = useTranslations();

  const [binId, setBinId] = useState(bins[0]?.id ?? "");
  const [skuId, setSkuId] = useState(skus[0]?.id ?? "");
  const [batchId, setBatchId] = useState("");
  const [qualityStatus, setQualityStatus] = useState<QualityStatus>("good");
  const [quantityDelta, setQuantityDelta] = useState("1");
  const [reasonCode, setReasonCode] = useState<ReasonCode>("opening_balance");
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>(
    initialFieldErrors,
  );

  const skuBatches = batches.filter((b) => !b.skuId || b.skuId === skuId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});

    try {
      const result = await createLostAndFoundAdjustmentAction({
        locale,
        warehouseId,
        input: {
          binId,
          skuId,
          batchId: batchId.length > 0 ? batchId : null,
          qualityStatus,
          quantityDelta: Number(quantityDelta),
          reasonCode,
          reasonExplanation: reasonExplanation.trim().length > 0 ? reasonExplanation.trim() : null,
        },
      });
      if (!result.ok) {
        setErrorMessage(
          result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
        );
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      onOpenChange(false);
      onSuccess(t("inventory.notices.adjustmentSaved"));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("inventory.dialogs.lostAndFoundTitle")}
      errorMessage={errorMessage}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.confirm")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t("inventory.fields.bin")}
          value={binId}
          onChange={(e) => setBinId(e.target.value)}
          options={bins.map((b) => ({ value: b.id, label: b.label }))}
          error={fieldErrors.binId?.[0]}
        />
        <SelectField
          label={t("inventory.fields.sku")}
          value={skuId}
          onChange={(e) => {
            setSkuId(e.target.value);
            setBatchId("");
          }}
          options={skus.map((s) => ({ value: s.id, label: s.label }))}
          error={fieldErrors.skuId?.[0]}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t("inventory.fields.batch")}
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
          placeholderOption={t("common.optional")}
          options={skuBatches.map((b) => ({ value: b.id, label: b.label }))}
          error={fieldErrors.batchId?.[0]}
        />
        <SelectField
          label={t("inventory.fields.qualityStatus")}
          value={qualityStatus}
          onChange={(e) => setQualityStatus(e.target.value as QualityStatus)}
          options={QUALITY_STATUSES.map((q) => ({
            value: q,
            label: t(`inventory.qualityStatuses.${q}`),
          }))}
          error={fieldErrors.qualityStatus?.[0]}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("inventory.fields.quantityDelta")}
          type="number"
          step={1}
          value={quantityDelta}
          onChange={(e) => setQuantityDelta(e.target.value)}
          error={fieldErrors.quantityDelta?.[0]}
        />
        <SelectField
          label={t("inventory.fields.reasonCode")}
          value={reasonCode}
          onChange={(e) => setReasonCode(e.target.value as ReasonCode)}
          options={REASON_CODES.map((code) => ({
            value: code,
            label: t(`inventory.reasonCodes.${code}`),
          }))}
          error={fieldErrors.reasonCode?.[0]}
        />
      </div>

      <TextAreaField
        label={t("inventory.fields.reasonExplanation")}
        value={reasonExplanation}
        onChange={(e) => setReasonExplanation(e.target.value)}
        required={reasonCode === "other"}
        error={fieldErrors.reasonExplanation?.[0]}
      />
    </FormDialog>
  );
}
