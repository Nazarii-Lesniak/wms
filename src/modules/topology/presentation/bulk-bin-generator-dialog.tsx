"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState, useTransition } from "react";
import { FormDialog, SelectField, StatusBadge, TextField } from "@/shared/ui";
import { STORAGE_MODES, TOPOLOGY_FREE_TIER_QUOTAS } from "../domain";
import type { ActiveBinQuotaSummary, ZoneSummaryDto } from "../service";
import { bulkGenerateBinsAction, type TopologyActionResult } from "./actions";
import { translateTopologyFieldError } from "./error-mapping";

export interface BulkGeneratorPreview {
  readonly valid: boolean;
  readonly batchCount: number;
  readonly quotaAfter: number;
  readonly exceedsBatchCap: boolean;
  readonly exceedsWarehouseQuota: boolean;
}

export function computeBulkGeneratorPreview(input: {
  readonly aisleFrom: string;
  readonly aisleTo: string;
  readonly rackFrom: string;
  readonly rackTo: string;
  readonly tierFrom: string;
  readonly tierTo: string;
  readonly slotType: "numeric" | "alpha";
  readonly slotFrom: string;
  readonly slotTo: string;
  readonly activeBinCount: number;
  readonly activeBinCap: number;
}): BulkGeneratorPreview {
  const aisleF = Number.parseInt(input.aisleFrom, 10);
  const aisleT = Number.parseInt(input.aisleTo, 10);
  const rackF = Number.parseInt(input.rackFrom, 10);
  const rackT = Number.parseInt(input.rackTo, 10);
  const tierF = Number.parseInt(input.tierFrom, 10);
  const tierT = Number.parseInt(input.tierTo, 10);

  if (
    !Number.isInteger(aisleF) ||
    !Number.isInteger(aisleT) ||
    !Number.isInteger(rackF) ||
    !Number.isInteger(rackT) ||
    !Number.isInteger(tierF) ||
    !Number.isInteger(tierT) ||
    aisleF < 1 ||
    rackF < 1 ||
    tierF < 1 ||
    aisleF > aisleT ||
    rackF > rackT ||
    tierF > tierT ||
    tierT > 99
  ) {
    return {
      valid: false,
      batchCount: 0,
      quotaAfter: input.activeBinCount,
      exceedsBatchCap: false,
      exceedsWarehouseQuota: false,
    };
  }

  let slotCount = 0;
  const fromNorm = input.slotFrom.trim().toUpperCase();
  const toNorm = input.slotTo.trim().toUpperCase();
  if (input.slotType === "alpha") {
    if (/^[A-Z]$/.test(fromNorm) && /^[A-Z]$/.test(toNorm) && fromNorm <= toNorm) {
      slotCount = toNorm.charCodeAt(0) - fromNorm.charCodeAt(0) + 1;
    }
  } else if (/^[1-9][0-9]{0,3}$/.test(fromNorm) && /^[1-9][0-9]{0,3}$/.test(toNorm)) {
    const fromNum = Number.parseInt(fromNorm, 10);
    const toNum = Number.parseInt(toNorm, 10);
    if (fromNum <= toNum) {
      slotCount = toNum - fromNum + 1;
    }
  }

  if (slotCount < 1) {
    return {
      valid: false,
      batchCount: 0,
      quotaAfter: input.activeBinCount,
      exceedsBatchCap: false,
      exceedsWarehouseQuota: false,
    };
  }

  const batchCount = (aisleT - aisleF + 1) * (rackT - rackF + 1) * (tierT - tierF + 1) * slotCount;
  const quotaAfter = input.activeBinCount + batchCount;

  return {
    valid: true,
    batchCount,
    quotaAfter,
    exceedsBatchCap: batchCount > TOPOLOGY_FREE_TIER_QUOTAS.bulkMaxBatchSize,
    exceedsWarehouseQuota: quotaAfter > input.activeBinCap,
  };
}

export interface BulkBinGeneratorDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly zones: readonly ZoneSummaryDto[];
  readonly quotaSummary: ActiveBinQuotaSummary;
  readonly onSuccess: (toastMessage: string) => void;
  readonly initialActionResult?: TopologyActionResult<unknown>;
}

export function BulkBinGeneratorDialog({
  open,
  onOpenChange,
  locale,
  warehouseId,
  zones,
  quotaSummary,
  onSuccess,
  initialActionResult,
}: BulkBinGeneratorDialogProps) {
  const t = useTranslations();

  const [zoneId, setZoneId] = useState(zones[0]?.id ?? "");
  const [aisleFrom, setAisleFrom] = useState("1");
  const [aisleTo, setAisleTo] = useState("1");
  const [rackFrom, setRackFrom] = useState("1");
  const [rackTo, setRackTo] = useState("2");
  const [tierFrom, setTierFrom] = useState("1");
  const [tierTo, setTierTo] = useState("2");
  const [slotType, setSlotType] = useState<"numeric" | "alpha">("alpha");
  const [slotFrom, setSlotFrom] = useState("A");
  const [slotTo, setSlotTo] = useState("B");
  const [storageMode, setStorageMode] = useState<string>("dynamic");
  const [maxWeightKg, setMaxWeightKg] = useState("");
  const [maxLengthCm, setMaxLengthCm] = useState("");
  const [maxWidthCm, setMaxWidthCm] = useState("");
  const [maxHeightCm, setMaxHeightCm] = useState("");
  const [actionResult, setActionResult] = useState<TopologyActionResult<unknown>>(
    initialActionResult ?? { ok: true },
  );
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (open) {
      setZoneId(zones[0]?.id ?? "");
      setActionResult({ ok: true });
    }
  }, [open, zones]);

  const preview = computeBulkGeneratorPreview({
    aisleFrom,
    aisleTo,
    rackFrom,
    rackTo,
    tierFrom,
    tierTo,
    slotType,
    slotFrom,
    slotTo,
    activeBinCount: quotaSummary.activeBinCount,
    activeBinCap: quotaSummary.activeBinCap,
  });

  function resolveFieldError(field: string): string | undefined {
    return translateTopologyFieldError(t, actionResult.fieldErrors?.[field]?.[0]);
  }

  function handleSlotTypeChange(nextType: "numeric" | "alpha") {
    setSlotType(nextType);
    if (nextType === "alpha") {
      setSlotFrom("A");
      setSlotTo("B");
    } else {
      setSlotFrom("1");
      setSlotTo("2");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await bulkGenerateBinsAction({
        locale,
        warehouseId,
        zoneId,
        aisleFrom: Number(aisleFrom),
        aisleTo: Number(aisleTo),
        rackFrom: Number(rackFrom),
        rackTo: Number(rackTo),
        tierFrom: Number(tierFrom),
        tierTo: Number(tierTo),
        slotType,
        slotFrom,
        slotTo,
        storageMode,
        maxWeightKg: maxWeightKg.trim() ? Number(maxWeightKg) : null,
        maxLengthCm: maxLengthCm.trim() ? Number(maxLengthCm) : null,
        maxWidthCm: maxWidthCm.trim() ? Number(maxWidthCm) : null,
        maxHeightCm: maxHeightCm.trim() ? Number(maxHeightCm) : null,
      });

      if (!result.ok) {
        setActionResult(result);
        return;
      }

      onOpenChange(false);
      onSuccess(
        t("topology.toasts.bulkCreated", {
          count: result.data?.createdCount ?? preview.batchCount,
        }),
      );
    });
  }

  let errorMessage: string | null = null;
  if (actionResult.errorKey === "errors.reasons.topology_bulk_rate_limit_exceeded") {
    errorMessage = t("topology.bulkRateLimitWait", {
      seconds: actionResult.errorParams?.seconds ?? 60,
    });
  } else if (actionResult.errorKey) {
    errorMessage = t(actionResult.errorKey, actionResult.errorParams);
  }

  const errorVariant =
    actionResult.errorKey === "errors.reasons.topology_bulk_rate_limit_exceeded" ||
    actionResult.errorKey === "errors.reasons.topology_custom_bin_quota_exceeded" ||
    actionResult.errorKey === "errors.reasons.topology_sandbox_bin_quota_exceeded"
      ? "warning"
      : "error";

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("topology.bulkGenerateTitle")}
      errorMessage={errorMessage}
      errorVariant={errorVariant}
      cancelLabel={t("common.cancel")}
      submitLabel={t("topology.bulkGenerateCta")}
      pendingLabel={t("common.saving")}
      pending={isPending}
      submitDisabled={isPending || zones.length === 0}
      onSubmit={handleSubmit}
    >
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

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label={t("topology.fields.aisleFrom")}
          type="number"
          min={1}
          max={9999}
          value={aisleFrom}
          onChange={(event) => setAisleFrom(event.target.value)}
          disabled={isPending}
          error={resolveFieldError("aisleFrom")}
        />
        <TextField
          label={t("topology.fields.aisleTo")}
          type="number"
          min={1}
          max={9999}
          value={aisleTo}
          onChange={(event) => setAisleTo(event.target.value)}
          disabled={isPending}
          error={resolveFieldError("aisleTo")}
        />
        <TextField
          label={t("topology.fields.rackFrom")}
          type="number"
          min={1}
          max={9999}
          value={rackFrom}
          onChange={(event) => setRackFrom(event.target.value)}
          disabled={isPending}
          error={resolveFieldError("rackFrom")}
        />
        <TextField
          label={t("topology.fields.rackTo")}
          type="number"
          min={1}
          max={9999}
          value={rackTo}
          onChange={(event) => setRackTo(event.target.value)}
          disabled={isPending}
          error={resolveFieldError("rackTo")}
        />
        <TextField
          label={t("topology.fields.tierFrom")}
          type="number"
          min={1}
          max={99}
          value={tierFrom}
          onChange={(event) => setTierFrom(event.target.value)}
          disabled={isPending}
          error={resolveFieldError("tierFrom")}
        />
        <TextField
          label={t("topology.fields.tierTo")}
          type="number"
          min={1}
          max={99}
          value={tierTo}
          onChange={(event) => setTierTo(event.target.value)}
          disabled={isPending}
          error={resolveFieldError("tierTo")}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SelectField
          label={t("topology.fields.slotType")}
          value={slotType}
          onChange={(event) => handleSlotTypeChange(event.target.value as "numeric" | "alpha")}
          disabled={isPending}
          options={[
            { value: "alpha", label: t("topology.slotTypes.alpha") },
            { value: "numeric", label: t("topology.slotTypes.numeric") },
          ]}
        />
        <TextField
          label={t("topology.fields.slotFrom")}
          value={slotFrom}
          onChange={(event) => setSlotFrom(event.target.value)}
          maxLength={4}
          disabled={isPending}
          error={resolveFieldError("slotFrom")}
        />
        <TextField
          label={t("topology.fields.slotTo")}
          value={slotTo}
          onChange={(event) => setSlotTo(event.target.value)}
          maxLength={4}
          disabled={isPending}
          error={resolveFieldError("slotTo")}
        />
      </div>

      <SelectField
        label={t("topology.fields.storageMode")}
        value={storageMode}
        onChange={(event) => setStorageMode(event.target.value)}
        disabled={isPending}
        options={STORAGE_MODES.map((mode) => ({
          value: mode,
          label: t(`topology.storageModes.${mode}`),
        }))}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <TextField
          label={t("topology.fields.maxWeightKg")}
          type="number"
          step="0.01"
          min="0.01"
          value={maxWeightKg}
          onChange={(event) => setMaxWeightKg(event.target.value)}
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
          disabled={isPending}
          error={resolveFieldError("maxHeightCm")}
        />
      </div>

      <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge
            variant={
              preview.exceedsBatchCap || preview.exceedsWarehouseQuota || !preview.valid
                ? "warning"
                : "info"
            }
          >
            {t("topology.hints.bulkPreview", {
              count: preview.batchCount,
              after: preview.quotaAfter,
              cap: quotaSummary.activeBinCap,
            })}
          </StatusBadge>
        </div>
        <p className="text-xs text-[var(--color-ink-muted)]">
          {t("topology.hints.snakeRouteOrder")}
        </p>
      </div>
    </FormDialog>
  );
}
