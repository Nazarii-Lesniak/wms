"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { ErrorAlert, FormDialog, TextField } from "@/shared/ui";
import type { BatchDto } from "../service";
import { createBatchAction, updateBatchDatesAction } from "./actions";

export interface BatchFormDialogProps {
  readonly open: boolean;
  readonly mode: "create" | "edit";
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly requiresExpiry: boolean;
  readonly batch?: BatchDto | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSuccess: (batch: BatchDto) => void;
}

export function BatchFormDialog({
  open,
  mode,
  locale,
  warehouseId,
  skuId,
  requiresExpiry,
  batch = null,
  onOpenChange,
  onSuccess,
}: BatchFormDialogProps) {
  const t = useTranslations();

  const [batchNumber, setBatchNumber] = useState(batch?.batchNumber ?? "");
  const [manufacturedDate, setManufacturedDate] = useState(batch?.manufacturedDate ?? "");
  const [expiryDate, setExpiryDate] = useState(batch?.expiryDate ?? "");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>({});

  useEffect(() => {
    if (!open) {
      return;
    }
    setBatchNumber(batch?.batchNumber ?? "");
    setManufacturedDate(batch?.manufacturedDate ?? "");
    setExpiryDate(batch?.expiryDate ?? "");
    setErrorMessage(null);
    setFieldErrors({});
  }, [open, batch]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});

    const result =
      mode === "create"
        ? await createBatchAction({
            locale,
            warehouseId,
            skuId,
            batchNumber,
            manufacturedDate: manufacturedDate || null,
            expiryDate: expiryDate || null,
          })
        : await updateBatchDatesAction({
            locale,
            warehouseId,
            skuId,
            batchId: batch?.id ?? "",
            manufacturedDate: manufacturedDate || null,
            expiryDate: expiryDate || null,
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
      title={mode === "create" ? t("catalog.registerBatch") : t("catalog.editBatchDates")}
      errorMessage={errorMessage}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        {requiresExpiry && (
          <ErrorAlert variant="info" message={t("catalog.fields.requiresExpiryHint")} />
        )}

        <TextField
          label={t("catalog.fields.batchNumber")}
          value={batchNumber}
          disabled={mode === "edit" || pending}
          error={fieldErrors.batchNumber?.[0] ?? fieldErrors.batch_number?.[0]}
          onChange={(event) => setBatchNumber(event.target.value)}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={t("catalog.fields.manufacturedDate")}
            type="date"
            value={manufacturedDate}
            disabled={pending}
            error={fieldErrors.manufactured_date?.[0]}
            onChange={(event) => setManufacturedDate(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.expiryDate")}
            type="date"
            required={requiresExpiry}
            value={expiryDate}
            disabled={pending}
            error={fieldErrors.expiry_date?.[0]}
            onChange={(event) => setExpiryDate(event.target.value)}
          />
        </div>
      </div>
    </FormDialog>
  );
}
