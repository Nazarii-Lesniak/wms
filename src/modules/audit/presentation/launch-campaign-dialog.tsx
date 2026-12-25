"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { CheckboxField, FormDialog, SelectField, TextField } from "@/shared/ui";
import {
  CYCLE_COUNT_SELECTION_MODES,
  type CycleCountSelectionMode,
  MAX_CAMPAIGN_BINS,
} from "../domain";
import { launchCycleCountCampaignAction } from "./actions";
import { resolveAuditError } from "./error-mapping";

export function buildLaunchCampaignPayload(input: {
  readonly title: string;
  readonly selectionMode: CycleCountSelectionMode;
  readonly targetZoneId?: string | null;
  readonly targetAisleFrom?: string | null;
  readonly targetAisleTo?: string | null;
  readonly binIds?: readonly string[];
  readonly targetSkuIds?: readonly string[];
}):
  | {
      readonly ok: true;
      readonly payload: {
        readonly title: string;
        readonly selectionMode: CycleCountSelectionMode;
        readonly targetZoneId: string | null;
        readonly targetAisleFrom: string | null;
        readonly targetAisleTo: string | null;
        readonly binIds: readonly string[];
        readonly targetSkuIds: readonly string[];
      };
    }
  | {
      readonly ok: false;
      readonly messageKey: string;
      readonly messageParams?: Readonly<Record<string, number>>;
      readonly message: string;
    } {
  const title = input.title.trim();
  if (!title) {
    return {
      ok: false,
      messageKey: "audit.validation.campaignTitleRequired",
      message: "Campaign title is required.",
    };
  }
  const binIds = input.binIds ?? [];
  const targetSkuIds = input.targetSkuIds ?? [];
  if (input.selectionMode === "bins" && binIds.length === 0) {
    return {
      ok: false,
      messageKey: "audit.validation.campaignBinsRequired",
      message: "Select at least one active Storage Bin.",
    };
  }
  if (binIds.length > MAX_CAMPAIGN_BINS) {
    return {
      ok: false,
      messageKey: "audit.validation.campaignBinsMax",
      messageParams: { max: MAX_CAMPAIGN_BINS },
      message: `Cannot target more than ${MAX_CAMPAIGN_BINS} Bins.`,
    };
  }
  if (input.selectionMode === "zone_range" && !input.targetZoneId) {
    return {
      ok: false,
      messageKey: "audit.validation.campaignZoneRequired",
      message: "Select a Storage Zone.",
    };
  }
  if (input.selectionMode === "sku_union" && targetSkuIds.length === 0) {
    return {
      ok: false,
      messageKey: "audit.validation.campaignSkusRequired",
      message: "Select at least one SKU.",
    };
  }

  return {
    ok: true,
    payload: {
      title,
      selectionMode: input.selectionMode,
      targetZoneId: input.selectionMode === "zone_range" ? (input.targetZoneId ?? null) : null,
      targetAisleFrom:
        input.selectionMode === "zone_range" && input.targetAisleFrom?.trim()
          ? input.targetAisleFrom.trim().toUpperCase()
          : null,
      targetAisleTo:
        input.selectionMode === "zone_range" && input.targetAisleTo?.trim()
          ? input.targetAisleTo.trim().toUpperCase()
          : null,
      binIds: input.selectionMode === "bins" ? binIds : [],
      targetSkuIds: input.selectionMode === "sku_union" ? targetSkuIds : [],
    },
  };
}

export interface LaunchCampaignDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly storageBins: readonly { readonly id: string; readonly label: string }[];
  readonly storageZones: readonly { readonly id: string; readonly label: string }[];
  readonly skus: readonly { readonly id: string; readonly label: string }[];
  readonly onLaunched?: (message: string) => void;
}

export function LaunchCampaignDialog({
  open,
  onOpenChange,
  warehouseId,
  storageBins,
  storageZones,
  skus,
  onLaunched,
}: LaunchCampaignDialogProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [selectionMode, setSelectionMode] = useState<CycleCountSelectionMode>("bins");
  const [targetZoneId, setTargetZoneId] = useState(storageZones[0]?.id ?? "");
  const [targetAisleFrom, setTargetAisleFrom] = useState("");
  const [targetAisleTo, setTargetAisleTo] = useState("");
  const [selectedBinIds, setSelectedBinIds] = useState<string[]>([]);
  const [selectedSkuIds, setSelectedSkuIds] = useState<string[]>([]);

  const toggleItem = (list: string[], setList: (next: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    const built = buildLaunchCampaignPayload({
      title,
      selectionMode,
      targetZoneId,
      targetAisleFrom,
      targetAisleTo,
      binIds: selectedBinIds,
      targetSkuIds: selectedSkuIds,
    });
    if (!built.ok) {
      setErrorMessage(
        built.messageParams ? t(built.messageKey, built.messageParams) : t(built.messageKey),
      );
      return;
    }

    startTransition(async () => {
      const res = await launchCycleCountCampaignAction(warehouseId, built.payload);
      if (!res.ok) {
        setErrorMessage(resolveAuditError(res.error).message);
        return;
      }
      const warnings: string[] = [];
      if (res.value.allocatedWarningBinIds.length > 0) {
        warnings.push(
          t("audit.campaigns.allocatedBinsWarning", {
            count: res.value.allocatedWarningBinIds.length,
          }),
        );
      }
      if (res.value.expectedWarningBinIds.length > 0) {
        warnings.push(
          t("audit.campaigns.expectedBinsWarning", {
            count: res.value.expectedWarningBinIds.length,
          }),
        );
      }
      onOpenChange(false);
      onLaunched?.(
        warnings.length > 0
          ? t("audit.campaigns.launchedToastWithWarnings", {
              count: res.value.totalBinsCount,
              warnings: warnings.join(", "),
            })
          : t("audit.campaigns.launchedToast", { count: res.value.totalBinsCount }),
      );
      router.refresh();
    });
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("audit.campaigns.launchButton")}
      description={t("audit.campaigns.fullBinNotice")}
      errorMessage={errorMessage}
      cancelLabel={t("audit.common.cancel")}
      submitLabel={t("audit.campaigns.launchButton")}
      pending={isPending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        <TextField
          label={t("audit.campaigns.titleLabel")}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
        />

        <SelectField
          label={t("audit.campaigns.selectionModeLabel")}
          value={selectionMode}
          options={CYCLE_COUNT_SELECTION_MODES.map((mode) => ({
            value: mode,
            label: t(`audit.campaigns.selectionModes.${mode}`),
          }))}
          onChange={(event) => setSelectionMode(event.target.value as CycleCountSelectionMode)}
        />

        {selectionMode === "bins" ? (
          <div className="max-h-48 space-y-2 overflow-y-auto rounded border border-[var(--color-border)] p-3">
            {storageBins.map((bin) => (
              <CheckboxField
                key={bin.id}
                label={bin.label}
                checked={selectedBinIds.includes(bin.id)}
                onCheckedChange={() => toggleItem(selectedBinIds, setSelectedBinIds, bin.id)}
              />
            ))}
          </div>
        ) : null}

        {selectionMode === "zone_range" ? (
          <div className="space-y-3">
            <SelectField
              label={t("audit.campaigns.storageZoneLabel")}
              value={targetZoneId}
              options={storageZones.map((zone) => ({ value: zone.id, label: zone.label }))}
              onChange={(event) => setTargetZoneId(event.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label={t("audit.campaigns.aisleFromLabel")}
                value={targetAisleFrom}
                onChange={(event) => setTargetAisleFrom(event.target.value)}
              />
              <TextField
                label={t("audit.campaigns.aisleToLabel")}
                value={targetAisleTo}
                onChange={(event) => setTargetAisleTo(event.target.value)}
              />
            </div>
          </div>
        ) : null}

        {selectionMode === "sku_union" ? (
          <div className="max-h-48 space-y-2 overflow-y-auto rounded border border-[var(--color-border)] p-3">
            {skus.map((sku) => (
              <CheckboxField
                key={sku.id}
                label={sku.label}
                checked={selectedSkuIds.includes(sku.id)}
                onCheckedChange={() => toggleItem(selectedSkuIds, setSelectedSkuIds, sku.id)}
              />
            ))}
          </div>
        ) : null}
      </div>
    </FormDialog>
  );
}
