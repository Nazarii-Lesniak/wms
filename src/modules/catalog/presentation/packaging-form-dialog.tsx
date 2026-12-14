"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { ErrorAlert, FormDialog, TextField } from "@/shared/ui";
import type { SkuPackagingDto } from "../service";
import { createSkuPackagingAction, updateSkuPackagingAction } from "./actions";

export interface PackagingFormDialogProps {
  readonly open: boolean;
  readonly mode: "create" | "edit";
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly packaging?: SkuPackagingDto | null;
  readonly multiplierLocked?: boolean;
  readonly barcodeLocked?: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSuccess: (packaging: SkuPackagingDto) => void;
}

export function PackagingFormDialog({
  open,
  mode,
  locale,
  warehouseId,
  skuId,
  packaging = null,
  multiplierLocked = false,
  barcodeLocked = false,
  onOpenChange,
  onSuccess,
}: PackagingFormDialogProps) {
  const t = useTranslations();

  const [tierName, setTierName] = useState(packaging?.tierName ?? "");
  const [multiplier, setMultiplier] = useState(
    packaging?.baseUomMultiplier ? String(packaging.baseUomMultiplier) : "12",
  );
  const [barcode, setBarcode] = useState(packaging?.barcode ?? "");
  const [weightKg, setWeightKg] = useState(packaging?.weightKg ? String(packaging.weightKg) : "");
  const [lengthCm, setLengthCm] = useState(packaging?.lengthCm ? String(packaging.lengthCm) : "");
  const [widthCm, setWidthCm] = useState(packaging?.widthCm ? String(packaging.widthCm) : "");
  const [heightCm, setHeightCm] = useState(packaging?.heightCm ? String(packaging.heightCm) : "");

  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>({});

  useEffect(() => {
    if (!open) {
      return;
    }
    setTierName(packaging?.tierName ?? "");
    setMultiplier(packaging?.baseUomMultiplier ? String(packaging.baseUomMultiplier) : "12");
    setBarcode(packaging?.barcode ?? "");
    setWeightKg(packaging?.weightKg ? String(packaging.weightKg) : "");
    setLengthCm(packaging?.lengthCm ? String(packaging.lengthCm) : "");
    setWidthCm(packaging?.widthCm ? String(packaging.widthCm) : "");
    setHeightCm(packaging?.heightCm ? String(packaging.heightCm) : "");
    setErrorMessage(null);
    setFieldErrors({});
  }, [open, packaging]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});

    const parsedMultiplier = Number(multiplier);
    const result =
      mode === "create"
        ? await createSkuPackagingAction({
            locale,
            warehouseId,
            skuId,
            tierName,
            baseUomMultiplier: parsedMultiplier,
            barcode: barcode || null,
            weightKg: weightKg || null,
            lengthCm: lengthCm || null,
            widthCm: widthCm || null,
            heightCm: heightCm || null,
          })
        : await updateSkuPackagingAction({
            locale,
            warehouseId,
            skuId,
            packagingId: packaging?.id ?? "",
            tierName,
            baseUomMultiplier: parsedMultiplier,
            barcode: barcode || null,
            weightKg: weightKg || null,
            lengthCm: lengthCm || null,
            widthCm: widthCm || null,
            heightCm: heightCm || null,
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
      title={mode === "create" ? t("catalog.addPackaging") : t("catalog.editPackaging")}
      errorMessage={errorMessage}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        {mode === "edit" && multiplierLocked && (
          <ErrorAlert variant="info" message={t("catalog.errors.packagingMultiplierImmutable")} />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={t("catalog.fields.tierName")}
            value={tierName}
            disabled={pending}
            error={fieldErrors.tierName?.[0] ?? fieldErrors.tier_name?.[0]}
            onChange={(event) => setTierName(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.multiplier")}
            type="number"
            min={2}
            step={1}
            value={multiplier}
            disabled={(mode === "edit" && multiplierLocked) || pending}
            error={fieldErrors.baseUomMultiplier?.[0] ?? fieldErrors.base_uom_multiplier?.[0]}
            onChange={(event) => setMultiplier(event.target.value)}
          />
        </div>

        <TextField
          label={t("catalog.fields.barcode")}
          value={barcode}
          disabled={(mode === "edit" && (barcodeLocked || multiplierLocked)) || pending}
          error={fieldErrors.barcode?.[0]}
          onChange={(event) => setBarcode(event.target.value)}
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <TextField
            label={t("catalog.fields.weightKg")}
            value={weightKg}
            disabled={pending}
            error={fieldErrors.weight_kg?.[0] ?? fieldErrors.weightKg?.[0]}
            onChange={(event) => setWeightKg(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.lengthCm")}
            value={lengthCm}
            disabled={pending}
            error={fieldErrors.length_cm?.[0] ?? fieldErrors.lengthCm?.[0]}
            onChange={(event) => setLengthCm(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.widthCm")}
            value={widthCm}
            disabled={pending}
            error={fieldErrors.width_cm?.[0] ?? fieldErrors.widthCm?.[0]}
            onChange={(event) => setWidthCm(event.target.value)}
          />
          <TextField
            label={t("catalog.fields.heightCm")}
            value={heightCm}
            disabled={pending}
            error={fieldErrors.height_cm?.[0] ?? fieldErrors.heightCm?.[0]}
            onChange={(event) => setHeightCm(event.target.value)}
          />
        </div>
      </div>
    </FormDialog>
  );
}
