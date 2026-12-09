"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState, useTransition } from "react";
import { FormDialog, SelectField, TextField } from "@/shared/ui";
import {
  formatCanonicalAddress,
  normalizeAisleOrRackSegment,
  normalizeSlotSegment,
  normalizeTierSegment,
  STORAGE_MODES,
} from "../domain";
import type { BinSummaryDto, ZoneSummaryDto } from "../service";
import { createBinAction, type TopologyActionResult, updateBinAction } from "./actions";
import { translateTopologyFieldError } from "./error-mapping";

export function computeBinAddressPreview(input: {
  readonly zoneCode: string;
  readonly aisle: string;
  readonly rack: string;
  readonly tier: string;
  readonly slot: string;
}): { readonly canonicalAddress: string | null; readonly tierLevel: number | null } {
  if (!input.zoneCode) {
    return { canonicalAddress: null, tierLevel: null };
  }
  const aisle = normalizeAisleOrRackSegment(input.aisle, "aisle");
  const rack = normalizeAisleOrRackSegment(input.rack, "rack");
  const parsedTier = Number(input.tier);
  const tier = normalizeTierSegment(parsedTier);
  const slot = normalizeSlotSegment(input.slot);

  if (!aisle.ok || !rack.ok || !tier.ok || !slot.ok) {
    return { canonicalAddress: null, tierLevel: tier.ok ? tier.value : null };
  }

  return {
    canonicalAddress: formatCanonicalAddress({
      zoneCode: input.zoneCode,
      aisle: aisle.value,
      rack: rack.value,
      tier: tier.value,
      slot: slot.value,
    }),
    tierLevel: tier.value,
  };
}

function parseOptionalNumberInput(
  raw: string,
): { readonly ok: true; readonly value: number | null } | { readonly ok: false } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { ok: false };
  }
  return { ok: true, value: parsed };
}

export interface BinFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly zones: readonly ZoneSummaryDto[];
  readonly bin: BinSummaryDto | null;
  readonly onSuccess: (toastMessage: string) => void;
}

export function BinFormDialog({
  open,
  onOpenChange,
  locale,
  warehouseId,
  zones,
  bin,
  onSuccess,
}: BinFormDialogProps) {
  const t = useTranslations();
  const isEdit = bin !== null;

  const [zoneId, setZoneId] = useState(bin?.zoneId ?? zones[0]?.id ?? "");
  const [aisle, setAisle] = useState(bin?.aisle ?? "");
  const [rack, setRack] = useState(bin?.rack ?? "");
  const [tier, setTier] = useState(bin ? String(bin.tier) : "1");
  const [slot, setSlot] = useState(bin?.slot ?? "");
  const [storageMode, setStorageMode] = useState<string>(bin?.storageMode ?? "dynamic");
  const [pickSequence, setPickSequence] = useState(
    bin?.pickSequence !== null && bin?.pickSequence !== undefined ? String(bin.pickSequence) : "",
  );
  const [maxWeightKg, setMaxWeightKg] = useState(
    bin?.maxWeightKg !== null && bin?.maxWeightKg !== undefined ? String(bin.maxWeightKg) : "",
  );
  const [maxLengthCm, setMaxLengthCm] = useState(
    bin?.maxLengthCm !== null && bin?.maxLengthCm !== undefined ? String(bin.maxLengthCm) : "",
  );
  const [maxWidthCm, setMaxWidthCm] = useState(
    bin?.maxWidthCm !== null && bin?.maxWidthCm !== undefined ? String(bin.maxWidthCm) : "",
  );
  const [maxHeightCm, setMaxHeightCm] = useState(
    bin?.maxHeightCm !== null && bin?.maxHeightCm !== undefined ? String(bin.maxHeightCm) : "",
  );
  const [actionResult, setActionResult] = useState<TopologyActionResult<unknown>>({ ok: true });
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (open) {
      setZoneId(bin?.zoneId ?? zones[0]?.id ?? "");
      setAisle(bin?.aisle ?? "");
      setRack(bin?.rack ?? "");
      setTier(bin ? String(bin.tier) : "1");
      setSlot(bin?.slot ?? "");
      setStorageMode(bin?.storageMode ?? "dynamic");
      setPickSequence(
        bin?.pickSequence !== null && bin?.pickSequence !== undefined
          ? String(bin.pickSequence)
          : "",
      );
      setMaxWeightKg(
        bin?.maxWeightKg !== null && bin?.maxWeightKg !== undefined ? String(bin.maxWeightKg) : "",
      );
      setMaxLengthCm(
        bin?.maxLengthCm !== null && bin?.maxLengthCm !== undefined ? String(bin.maxLengthCm) : "",
      );
      setMaxWidthCm(
        bin?.maxWidthCm !== null && bin?.maxWidthCm !== undefined ? String(bin.maxWidthCm) : "",
      );
      setMaxHeightCm(
        bin?.maxHeightCm !== null && bin?.maxHeightCm !== undefined ? String(bin.maxHeightCm) : "",
      );
      setActionResult({ ok: true });
    }
  }, [open, bin, zones]);

  const selectedZone = zones.find((z) => z.id === zoneId) ?? null;
  const preview = computeBinAddressPreview({
    zoneCode: selectedZone?.code ?? "",
    aisle,
    rack,
    tier,
    slot,
  });

  function resolveFieldError(field: string): string | undefined {
    return translateTopologyFieldError(t, actionResult.fieldErrors?.[field]?.[0]);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedPick = parseOptionalNumberInput(pickSequence);
    const parsedWeight = parseOptionalNumberInput(maxWeightKg);
    const parsedLength = parseOptionalNumberInput(maxLengthCm);
    const parsedWidth = parseOptionalNumberInput(maxWidthCm);
    const parsedHeight = parseOptionalNumberInput(maxHeightCm);

    if (
      !parsedPick.ok ||
      !parsedWeight.ok ||
      !parsedLength.ok ||
      !parsedWidth.ok ||
      !parsedHeight.ok
    ) {
      setActionResult({
        ok: false,
        errorKey: "errors.reasons.topology_validation_failed",
      });
      return;
    }

    startTransition(async () => {
      const result = isEdit
        ? await updateBinAction({
            locale,
            warehouseId,
            binId: bin.id,
            storageMode,
            pickSequence: parsedPick.value,
            maxWeightKg: parsedWeight.value,
            maxLengthCm: parsedLength.value,
            maxWidthCm: parsedWidth.value,
            maxHeightCm: parsedHeight.value,
          })
        : await createBinAction({
            locale,
            warehouseId,
            zoneId,
            aisle,
            rack,
            tier: Number(tier),
            slot,
            storageMode,
            pickSequence: parsedPick.value,
            maxWeightKg: parsedWeight.value,
            maxLengthCm: parsedLength.value,
            maxWidthCm: parsedWidth.value,
            maxHeightCm: parsedHeight.value,
          });

      if (!result.ok) {
        setActionResult(result);
        return;
      }

      onOpenChange(false);
      onSuccess(t(isEdit ? "topology.toasts.binUpdated" : "topology.toasts.binCreated"));
    });
  }

  const errorBannerText = actionResult.errorKey
    ? t(actionResult.errorKey, actionResult.errorParams)
    : null;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t(isEdit ? "topology.editBinTitle" : "topology.createBinTitle")}
      errorMessage={errorBannerText}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={isPending}
      onSubmit={handleSubmit}
    >
      {isEdit ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label={t("topology.fields.canonicalAddress")}
            value={bin.canonicalAddress}
            disabled
            readOnly
          />
          <TextField
            label={t("topology.fields.tierLevel")}
            value={String(bin.tierLevel)}
            disabled
            readOnly
          />
        </div>
      ) : (
        <>
          <SelectField
            label={t("topology.fields.targetZone")}
            value={zoneId}
            onChange={(event) => setZoneId(event.target.value)}
            disabled={isPending}
            options={zones.map((z) => ({
              value: z.id,
              label: `${z.code} — ${z.displayName}`,
            }))}
            error={resolveFieldError("zoneId")}
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <TextField
              label={t("topology.fields.aisle")}
              value={aisle}
              onChange={(event) => setAisle(event.target.value)}
              maxLength={4}
              placeholder="01"
              disabled={isPending}
              error={resolveFieldError("aisle")}
            />
            <TextField
              label={t("topology.fields.rack")}
              value={rack}
              onChange={(event) => setRack(event.target.value)}
              maxLength={4}
              placeholder="02"
              disabled={isPending}
              error={resolveFieldError("rack")}
            />
            <TextField
              label={t("topology.fields.tier")}
              type="number"
              min={1}
              max={99}
              value={tier}
              onChange={(event) => setTier(event.target.value)}
              disabled={isPending}
              error={resolveFieldError("tier")}
            />
            <TextField
              label={t("topology.fields.slot")}
              value={slot}
              onChange={(event) => setSlot(event.target.value)}
              maxLength={4}
              placeholder="A"
              disabled={isPending}
              error={resolveFieldError("slot")}
            />
          </div>

          {preview.canonicalAddress && preview.tierLevel !== null ? (
            <p className="rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] px-3 py-2 font-mono text-xs text-[var(--color-ink)]">
              {t("topology.hints.addressPreview", {
                address: preview.canonicalAddress,
                tierLevel: preview.tierLevel,
              })}
            </p>
          ) : null}
        </>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SelectField
          label={t("topology.fields.storageMode")}
          value={storageMode}
          onChange={(event) => setStorageMode(event.target.value)}
          disabled={isPending}
          options={STORAGE_MODES.map((mode) => ({
            value: mode,
            label: t(`topology.storageModes.${mode}`),
          }))}
          error={resolveFieldError("storageMode")}
        />

        <TextField
          label={t("topology.fields.pickSequence")}
          type="number"
          min={1}
          value={pickSequence}
          onChange={(event) => setPickSequence(event.target.value)}
          hint={t("topology.fields.pickSequenceHint")}
          disabled={isPending}
          error={resolveFieldError("pickSequence")}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <TextField
          label={t("topology.fields.maxWeightKg")}
          type="number"
          step="0.01"
          min="0.01"
          value={maxWeightKg}
          onChange={(event) => setMaxWeightKg(event.target.value)}
          placeholder="500"
          disabled={isPending}
          error={resolveFieldError("maxWeightKg")}
        />
        <TextField
          label={t("topology.fields.maxLengthCm")}
          type="number"
          step="0.01"
          min="0.01"
          value={maxLengthCm}
          onChange={(event) => setMaxLengthCm(event.target.value)}
          placeholder="120"
          disabled={isPending}
          error={resolveFieldError("maxLengthCm")}
        />
        <TextField
          label={t("topology.fields.maxWidthCm")}
          type="number"
          step="0.01"
          min="0.01"
          value={maxWidthCm}
          onChange={(event) => setMaxWidthCm(event.target.value)}
          placeholder="80"
          disabled={isPending}
          error={resolveFieldError("maxWidthCm")}
        />
        <TextField
          label={t("topology.fields.maxHeightCm")}
          type="number"
          step="0.01"
          min="0.01"
          value={maxHeightCm}
          onChange={(event) => setMaxHeightCm(event.target.value)}
          placeholder="150"
          disabled={isPending}
          error={resolveFieldError("maxHeightCm")}
        />
      </div>
    </FormDialog>
  );
}
