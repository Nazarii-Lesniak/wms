"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import {
  CheckboxField,
  ErrorAlert,
  FormDialog,
  ImageUploadField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/shared/ui";
import { BASE_UOM_VALUES } from "../domain";
import type { SkuCategorySummaryDto, SkuDto } from "../service";
import { createSkuFormAction, updateSkuFormAction } from "./actions";

export interface SkuFormDialogProps {
  readonly open: boolean;
  readonly mode: "create" | "edit";
  readonly locale: string;
  readonly warehouseId: string;
  readonly categories: readonly SkuCategorySummaryDto[];
  readonly sku?: SkuDto | null;
  readonly thumbnailUrl?: string | null;
  readonly baseUomLocked?: boolean;
  readonly trackingFlagsLocked?: boolean;
  readonly barcodeLocked?: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSuccess: (sku: SkuDto) => void;
}

export function SkuFormDialog({
  open,
  mode,
  locale,
  warehouseId,
  categories,
  sku = null,
  thumbnailUrl = null,
  baseUomLocked = false,
  trackingFlagsLocked = false,
  barcodeLocked = false,
  onOpenChange,
  onSuccess,
}: SkuFormDialogProps) {
  const t = useTranslations();

  const [skuCode, setSkuCode] = useState(sku?.skuCode ?? "");
  const [name, setName] = useState(sku?.name ?? "");
  const [categoryId, setCategoryId] = useState(sku?.categoryId ?? "");
  const [baseUom, setBaseUom] = useState<string>(sku?.baseUom ?? "piece");
  const [barcode, setBarcode] = useState(sku?.barcode ?? "");
  const [weightKg, setWeightKg] = useState(sku?.weightKg ? String(sku.weightKg) : "");
  const [lengthCm, setLengthCm] = useState(sku?.lengthCm ? String(sku.lengthCm) : "");
  const [widthCm, setWidthCm] = useState(sku?.widthCm ? String(sku.widthCm) : "");
  const [heightCm, setHeightCm] = useState(sku?.heightCm ? String(sku.heightCm) : "");
  const [description, setDescription] = useState(sku?.description ?? "");
  const [trackBatches, setTrackBatches] = useState(sku?.trackBatches ?? false);
  const [requiresExpiry, setRequiresExpiry] = useState(sku?.requiresExpiry ?? false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [removeThumbnail, setRemoveThumbnail] = useState(false);

  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>({});

  useEffect(() => {
    if (!open) {
      return;
    }
    setSkuCode(sku?.skuCode ?? "");
    setName(sku?.name ?? "");
    setCategoryId(sku?.categoryId ?? "");
    setBaseUom(sku?.baseUom ?? "piece");
    setBarcode(sku?.barcode ?? "");
    setWeightKg(sku?.weightKg ? String(sku.weightKg) : "");
    setLengthCm(sku?.lengthCm ? String(sku.lengthCm) : "");
    setWidthCm(sku?.widthCm ? String(sku.widthCm) : "");
    setHeightCm(sku?.heightCm ? String(sku.heightCm) : "");
    setDescription(sku?.description ?? "");
    setTrackBatches(sku?.trackBatches ?? false);
    setRequiresExpiry(sku?.requiresExpiry ?? false);
    setSelectedFile(null);
    setRemoveThumbnail(false);
    setFormError(null);
    setFieldErrors({});
  }, [open, sku]);

  const selectableCategories = categories.filter(
    (category) => category.isActive || (mode === "edit" && category.id === sku?.categoryId),
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setFormError(null);
    setFieldErrors({});

    const formData = new FormData();
    formData.set("skuCode", skuCode);
    formData.set("name", name);
    formData.set("categoryId", categoryId);
    formData.set("baseUom", baseUom);
    formData.set("barcode", barcode);
    formData.set("weightKg", weightKg);
    formData.set("lengthCm", lengthCm);
    formData.set("widthCm", widthCm);
    formData.set("heightCm", heightCm);
    formData.set("description", description);
    formData.set("trackBatches", String(trackBatches));
    formData.set("requiresExpiry", String(requiresExpiry));
    formData.set("removeThumbnail", String(removeThumbnail));
    if (selectedFile) {
      formData.set("thumbnail", selectedFile);
    }

    const result =
      mode === "create"
        ? await createSkuFormAction({ locale, warehouseId, formData })
        : await updateSkuFormAction({ locale, warehouseId, skuId: sku?.id ?? "", formData });

    setPending(false);
    if (!result.ok || !result.data) {
      if (result.errorKey) {
        setFormError(t(result.errorKey, result.errorParams));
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
      title={mode === "create" ? t("catalog.createSku") : t("catalog.editSku")}
      errorMessage={formError}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        {mode === "edit" && (baseUomLocked || trackingFlagsLocked || barcodeLocked) && (
          <ErrorAlert
            variant="info"
            message={
              barcodeLocked
                ? t("catalog.errors.barcodeImmutable")
                : t("catalog.errors.baseUomImmutable")
            }
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={t("catalog.fields.skuCode")}
            value={skuCode}
            disabled={mode === "edit" || pending}
            error={fieldErrors.skuCode?.[0] ?? fieldErrors.sku_code?.[0]}
            onChange={(event) => setSkuCode(event.target.value)}
          />
          <SelectField
            label={t("catalog.fields.baseUom")}
            value={baseUom}
            disabled={(mode === "edit" && baseUomLocked) || pending}
            options={BASE_UOM_VALUES.map((uom) => ({
              value: uom,
              label: t(`catalog.uoms.${uom}`),
            }))}
            error={fieldErrors.baseUom?.[0] ?? fieldErrors.base_uom?.[0]}
            onChange={(event) => setBaseUom(event.target.value)}
          />
        </div>

        <TextField
          label={t("catalog.fields.name")}
          value={name}
          disabled={pending}
          error={fieldErrors.name?.[0]}
          onChange={(event) => setName(event.target.value)}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField
            label={t("catalog.fields.category")}
            value={categoryId}
            disabled={pending}
            options={[
              { value: "", label: t("catalog.fields.noCategory") },
              ...selectableCategories.map((category) => ({
                value: category.id,
                label: category.isActive
                  ? category.name
                  : `${category.name} (${t("catalog.status.inactive")})`,
              })),
            ]}
            error={fieldErrors.categoryId?.[0]}
            onChange={(event) => setCategoryId(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.barcode")}
            value={barcode}
            disabled={(mode === "edit" && barcodeLocked) || pending}
            error={fieldErrors.barcode?.[0]}
            onChange={(event) => setBarcode(event.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <TextField
            label={t("catalog.fields.weightKg")}
            value={weightKg}
            disabled={pending}
            error={fieldErrors.weight_kg?.[0]}
            onChange={(event) => setWeightKg(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.lengthCm")}
            value={lengthCm}
            disabled={pending}
            error={fieldErrors.length_cm?.[0]}
            onChange={(event) => setLengthCm(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.widthCm")}
            value={widthCm}
            disabled={pending}
            error={fieldErrors.width_cm?.[0]}
            onChange={(event) => setWidthCm(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.heightCm")}
            value={heightCm}
            disabled={pending}
            error={fieldErrors.height_cm?.[0]}
            onChange={(event) => setHeightCm(event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <CheckboxField
            label={t("catalog.fields.trackBatches")}
            description={t("catalog.fields.trackBatchesHint")}
            checked={trackBatches}
            disabled={(mode === "edit" && trackingFlagsLocked) || pending}
            onCheckedChange={(checked) => {
              setTrackBatches(checked);
              if (!checked) {
                setRequiresExpiry(false);
              }
            }}
          />
          <CheckboxField
            label={t("catalog.fields.requiresExpiry")}
            description={t("catalog.fields.requiresExpiryHint")}
            checked={requiresExpiry}
            disabled={!trackBatches || (mode === "edit" && trackingFlagsLocked) || pending}
            onCheckedChange={setRequiresExpiry}
          />
        </div>

        <ImageUploadField
          label={t("catalog.fields.thumbnail")}
          chooseLabel={t("catalog.fields.chooseImage")}
          replaceLabel={t("catalog.fields.replaceImage")}
          removeLabel={t("catalog.fields.removeImage")}
          currentUrl={thumbnailUrl}
          selectedFileName={selectedFile?.name ?? null}
          removeChecked={removeThumbnail}
          disabled={pending}
          error={fieldErrors.thumbnail?.[0]}
          onFileChange={setSelectedFile}
          onRemoveToggle={setRemoveThumbnail}
        />

        <TextAreaField
          label={t("catalog.fields.description")}
          value={description}
          maxLength={1000}
          disabled={pending}
          error={fieldErrors.description?.[0]}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
    </FormDialog>
  );
}
