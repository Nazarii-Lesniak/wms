"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { BarcodeScanInput, FormDialog, SelectField, TextField } from "@/shared/ui";
import { QUALITY_STATUSES, type QualityStatus } from "../domain";
import { createManualStockMoveAction } from "./actions";
import type { InventorySelectItem } from "./types";

export interface ManualMoveDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly bins: readonly InventorySelectItem[];
  readonly skus: readonly InventorySelectItem[];
  readonly batches: readonly InventorySelectItem[];
  readonly packagings: readonly InventorySelectItem[];
  readonly initialSourceBinId?: string;
  readonly initialSkuId?: string;
  readonly initialBatchId?: string | null;
  readonly initialQualityStatus?: QualityStatus;
  readonly initialError?: string | null;
  readonly initialFieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly onSuccess: (message: string) => void;
}

export function ManualMoveDialog({
  open,
  onOpenChange,
  locale,
  warehouseId,
  bins,
  skus,
  batches,
  packagings,
  initialSourceBinId,
  initialSkuId,
  initialBatchId = null,
  initialQualityStatus = "good",
  initialError = null,
  initialFieldErrors = {},
  onSuccess,
}: ManualMoveDialogProps) {
  const t = useTranslations();

  const [sourceBinId, setSourceBinId] = useState(initialSourceBinId ?? bins[0]?.id ?? "");
  const [destinationBinId, setDestinationBinId] = useState(bins[1]?.id ?? bins[0]?.id ?? "");
  const [skuId, setSkuId] = useState(initialSkuId ?? skus[0]?.id ?? "");
  const [batchId, setBatchId] = useState(initialBatchId ?? "");
  const [qualityStatus, setQualityStatus] = useState<QualityStatus>(initialQualityStatus);
  const [packagingId, setPackagingId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>(
    initialFieldErrors,
  );

  const skuBatches = batches.filter((b) => !b.skuId || b.skuId === skuId);
  const skuPackagings = packagings.filter((p) => !p.skuId || p.skuId === skuId);

  const selectedPackaging = skuPackagings.find((p) => p.id === packagingId);
  const parsedQuantity = Number(quantity);
  const previewBaseUnits =
    Number.isInteger(parsedQuantity) && parsedQuantity > 0
      ? parsedQuantity * (selectedPackaging?.multiplier ?? 1)
      : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});

    try {
      const result = await createManualStockMoveAction({
        locale,
        warehouseId,
        input: {
          sourceBinId,
          destinationBinId,
          skuId,
          batchId: batchId.length > 0 ? batchId : null,
          qualityStatus,
          quantity: Number(quantity),
          packagingId: packagingId.length > 0 ? packagingId : null,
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
      onSuccess(t("inventory.notices.manualMoveSaved"));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("inventory.dialogs.manualMoveTitle")}
      errorMessage={errorMessage}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.confirm")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <SelectField
            label={t("inventory.fields.sourceBin")}
            value={sourceBinId}
            onChange={(e) => setSourceBinId(e.target.value)}
            options={bins.map((b) => ({ value: b.id, label: b.label }))}
            error={fieldErrors.sourceBinId?.[0]}
          />
          <BarcodeScanInput
            label={`${t("inventory.fields.sourceBin")} · ${t("inventory.scan.button")}`}
            placeholder={t("inventory.scan.placeholder")}
            scanLabel={t("inventory.scan.button")}
            cameraLabel={t("inventory.scan.camera")}
            simulateLabel={t("inventory.scan.simulate")}
            matchedLabel={(address) => t("inventory.scan.matched", { address })}
            notFoundLabel={t("inventory.scan.notFound")}
            options={bins}
            value={sourceBinId}
            onSelectId={setSourceBinId}
            simulateFallbackIndex={0}
          />
        </div>
        <div className="space-y-2">
          <SelectField
            label={t("inventory.fields.destinationBin")}
            value={destinationBinId}
            onChange={(e) => setDestinationBinId(e.target.value)}
            options={bins.map((b) => ({ value: b.id, label: b.label }))}
            error={fieldErrors.destinationBinId?.[0]}
          />
          <BarcodeScanInput
            label={`${t("inventory.fields.destinationBin")} · ${t("inventory.scan.button")}`}
            placeholder={t("inventory.scan.placeholder")}
            scanLabel={t("inventory.scan.button")}
            cameraLabel={t("inventory.scan.camera")}
            simulateLabel={t("inventory.scan.simulate")}
            matchedLabel={(address) => t("inventory.scan.matched", { address })}
            notFoundLabel={t("inventory.scan.notFound")}
            options={bins}
            value={destinationBinId}
            onSelectId={setDestinationBinId}
            simulateFallbackIndex={1}
          />
        </div>
      </div>

      <SelectField
        label={t("inventory.fields.sku")}
        value={skuId}
        onChange={(e) => {
          setSkuId(e.target.value);
          setBatchId("");
          setPackagingId("");
        }}
        options={skus.map((s) => ({ value: s.id, label: s.label }))}
        error={fieldErrors.skuId?.[0]}
      />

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
        <SelectField
          label={t("inventory.fields.packaging")}
          value={packagingId}
          onChange={(e) => setPackagingId(e.target.value)}
          placeholderOption={t("inventory.fields.baseUomOption")}
          options={skuPackagings.map((p) => ({ value: p.id, label: p.label }))}
          error={fieldErrors.packagingId?.[0]}
        />
        <TextField
          label={t("inventory.fields.quantity")}
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          hint={
            previewBaseUnits !== null
              ? t("inventory.fields.baseUomHint", { quantity: previewBaseUnits })
              : undefined
          }
          error={fieldErrors.quantity?.[0]}
        />
      </div>
    </FormDialog>
  );
}
