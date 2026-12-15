"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { CheckboxField, FormDialog, SelectField, TextField } from "@/shared/ui";
import { PUTAWAY_RULE_KINDS, type PutawayRuleKind } from "../domain";
import type { PutawayRuleDirectoryItem } from "../service";
import { createPutawayRuleAction, updatePutawayRuleAction } from "./actions";
import type { InventorySelectItem } from "./types";

export interface PutawayRuleFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly rule?: PutawayRuleDirectoryItem | null;
  readonly staticBins: readonly InventorySelectItem[];
  readonly skus: readonly InventorySelectItem[];
  readonly categories: readonly InventorySelectItem[];
  readonly storageZones: readonly InventorySelectItem[];
  readonly initialError?: string | null;
  readonly initialFieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly onSuccess: (message: string) => void;
}

export function PutawayRuleFormDialog({
  open,
  onOpenChange,
  locale,
  warehouseId,
  rule = null,
  staticBins,
  skus,
  categories,
  storageZones,
  initialError = null,
  initialFieldErrors = {},
  onSuccess,
}: PutawayRuleFormDialogProps) {
  const t = useTranslations();
  const isEditing = Boolean(rule);

  const [ruleKind, setRuleKind] = useState<PutawayRuleKind>(rule?.ruleKind ?? "static_bin");
  const [staticBinId, setStaticBinId] = useState(rule?.staticBinId ?? staticBins[0]?.id ?? "");
  const [skuId, setSkuId] = useState(rule ? (rule.skuId ?? "") : (skus[0]?.id ?? ""));
  const [skuCategoryId, setSkuCategoryId] = useState(rule?.skuCategoryId ?? "");
  const [targetZoneId, setTargetZoneId] = useState(rule?.targetZoneId ?? "");
  const [minTierLevel, setMinTierLevel] = useState(
    rule?.minTierLevel !== null && rule?.minTierLevel !== undefined
      ? String(rule.minTierLevel)
      : "",
  );
  const [maxTierLevel, setMaxTierLevel] = useState(
    rule?.maxTierLevel !== null && rule?.maxTierLevel !== undefined
      ? String(rule.maxTierLevel)
      : "",
  );
  const [allowMixedSku, setAllowMixedSku] = useState(rule?.allowMixedSku ?? true);
  const [allowMixedBatch, setAllowMixedBatch] = useState(rule?.allowMixedBatch ?? true);
  const [priorityRank, setPriorityRank] = useState(String(rule?.priorityRank ?? 1));
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [fieldErrors, setFieldErrors] =
    useState<Readonly<Record<string, readonly string[]>>>(initialFieldErrors);

  function handleRuleKindChange(nextKind: PutawayRuleKind) {
    setRuleKind(nextKind);
    setErrorMessage(null);
    setFieldErrors({});
    if (nextKind === "static_bin") {
      setSkuCategoryId("");
      setTargetZoneId("");
      setMinTierLevel("");
      setMaxTierLevel("");
    } else {
      setStaticBinId("");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});

    try {
      const parsedMin = minTierLevel.trim() ? Number(minTierLevel) : null;
      const parsedMax = maxTierLevel.trim() ? Number(maxTierLevel) : null;
      const parsedPriority = priorityRank.trim() ? Number(priorityRank) : Number.NaN;

      const result =
        isEditing && rule
          ? await updatePutawayRuleAction({
              locale,
              warehouseId,
              ruleId: rule.id,
              input: {
                targetZoneId: ruleKind === "dynamic" && targetZoneId ? targetZoneId : null,
                minTierLevel: ruleKind === "dynamic" ? parsedMin : null,
                maxTierLevel: ruleKind === "dynamic" ? parsedMax : null,
                allowMixedSku,
                allowMixedBatch,
                priorityRank: parsedPriority,
              },
            })
          : await createPutawayRuleAction({
              locale,
              warehouseId,
              input: {
                ruleKind,
                staticBinId: ruleKind === "static_bin" && staticBinId ? staticBinId : null,
                skuId: skuId || null,
                skuCategoryId: ruleKind === "dynamic" && skuCategoryId ? skuCategoryId : null,
                targetZoneId: ruleKind === "dynamic" && targetZoneId ? targetZoneId : null,
                minTierLevel: ruleKind === "dynamic" ? parsedMin : null,
                maxTierLevel: ruleKind === "dynamic" ? parsedMax : null,
                allowMixedSku: ruleKind === "static_bin" ? false : allowMixedSku,
                allowMixedBatch,
                priorityRank: parsedPriority,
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
      onSuccess(
        isEditing ? t("inventory.notices.ruleUpdated") : t("inventory.notices.ruleCreated"),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        isEditing ? t("inventory.dialogs.editRuleTitle") : t("inventory.dialogs.createRuleTitle")
      }
      errorMessage={errorMessage}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t("inventory.fields.ruleKind")}
          value={ruleKind}
          disabled={isEditing}
          onChange={(e) => handleRuleKindChange(e.target.value as PutawayRuleKind)}
          options={PUTAWAY_RULE_KINDS.map((kind) => ({
            value: kind,
            label: t(`inventory.ruleKinds.${kind}`),
          }))}
          error={fieldErrors.ruleKind?.[0]}
        />
        <TextField
          label={t("inventory.fields.priorityRank")}
          type="number"
          min={1}
          step={1}
          value={priorityRank}
          onChange={(e) => setPriorityRank(e.target.value)}
          error={fieldErrors.priorityRank?.[0]}
        />
      </div>

      {ruleKind === "static_bin" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label={t("inventory.fields.staticBin")}
            value={staticBinId}
            disabled={isEditing}
            onChange={(e) => setStaticBinId(e.target.value)}
            options={staticBins.map((b) => ({ value: b.id, label: b.label }))}
            error={fieldErrors.staticBinId?.[0]}
          />
          <SelectField
            label={t("inventory.fields.sku")}
            value={skuId}
            disabled={isEditing}
            onChange={(e) => setSkuId(e.target.value)}
            options={skus.map((s) => ({ value: s.id, label: s.label }))}
            error={fieldErrors.skuId?.[0]}
          />
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label={t("inventory.fields.sku")}
              value={skuId}
              disabled={isEditing}
              onChange={(e) => setSkuId(e.target.value)}
              placeholderOption={t("common.optional")}
              options={skus.map((s) => ({ value: s.id, label: s.label }))}
              error={fieldErrors.skuId?.[0]}
            />
            <SelectField
              label={t("inventory.fields.skuCategory")}
              value={skuCategoryId}
              disabled={isEditing}
              onChange={(e) => setSkuCategoryId(e.target.value)}
              placeholderOption={t("common.optional")}
              options={categories.map((c) => ({ value: c.id, label: c.label }))}
              error={fieldErrors.skuCategoryId?.[0]}
            />
          </div>

          <SelectField
            label={t("inventory.fields.targetZone")}
            value={targetZoneId}
            onChange={(e) => setTargetZoneId(e.target.value)}
            placeholderOption={t("common.optional")}
            options={storageZones.map((z) => ({ value: z.id, label: z.label }))}
            error={fieldErrors.targetZoneId?.[0]}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("inventory.fields.minTierLevel")}
              type="number"
              min={1}
              max={99}
              step={1}
              value={minTierLevel}
              onChange={(e) => setMinTierLevel(e.target.value)}
              error={fieldErrors.minTierLevel?.[0]}
            />
            <TextField
              label={t("inventory.fields.maxTierLevel")}
              type="number"
              min={1}
              max={99}
              step={1}
              value={maxTierLevel}
              onChange={(e) => setMaxTierLevel(e.target.value)}
              error={fieldErrors.maxTierLevel?.[0]}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <CheckboxField
              label={t("inventory.fields.allowMixedSku")}
              checked={allowMixedSku}
              onCheckedChange={setAllowMixedSku}
            />
            <CheckboxField
              label={t("inventory.fields.allowMixedBatch")}
              checked={allowMixedBatch}
              onCheckedChange={setAllowMixedBatch}
            />
          </div>
        </>
      )}
    </FormDialog>
  );
}
