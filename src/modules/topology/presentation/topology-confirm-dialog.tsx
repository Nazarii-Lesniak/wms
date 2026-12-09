"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { ConfirmDialog, ErrorAlert } from "@/shared/ui";
import type { ZoneType } from "../domain";
import {
  deactivateBinAction,
  deleteBinAction,
  deleteZoneAction,
  reactivateBinAction,
  type TopologyActionResult,
} from "./actions";

export type TopologyConfirmTarget =
  | { readonly kind: "deleteZone"; readonly zoneId: string; readonly zoneCode: string }
  | { readonly kind: "deactivateBin"; readonly binId: string; readonly canonicalAddress: string }
  | { readonly kind: "reactivateBin"; readonly binId: string; readonly canonicalAddress: string }
  | { readonly kind: "deleteBin"; readonly binId: string; readonly canonicalAddress: string };

export function resolveTopologyConfirmModeConfig(target: TopologyConfirmTarget): {
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly confirmLabelKey: string;
  readonly toastKey: string;
  readonly variant: "primary" | "danger";
  readonly titleParams: Readonly<Record<string, string>>;
} {
  switch (target.kind) {
    case "deleteZone":
      return {
        titleKey: "topology.confirm.deleteZoneTitle",
        descriptionKey: "topology.confirm.deleteZoneDescription",
        confirmLabelKey: "topology.deleteZoneCta",
        toastKey: "topology.toasts.zoneDeleted",
        variant: "danger",
        titleParams: { code: target.zoneCode },
      };
    case "deactivateBin":
      return {
        titleKey: "topology.confirm.deactivateBinTitle",
        descriptionKey: "topology.confirm.deactivateBinDescription",
        confirmLabelKey: "topology.deactivateCta",
        toastKey: "topology.toasts.binDeactivated",
        variant: "primary",
        titleParams: { address: target.canonicalAddress },
      };
    case "reactivateBin":
      return {
        titleKey: "topology.confirm.reactivateBinTitle",
        descriptionKey: "topology.confirm.reactivateBinDescription",
        confirmLabelKey: "topology.reactivateCta",
        toastKey: "topology.toasts.binReactivated",
        variant: "primary",
        titleParams: { address: target.canonicalAddress },
      };
    case "deleteBin":
      return {
        titleKey: "topology.confirm.deleteBinTitle",
        descriptionKey: "topology.confirm.deleteBinDescription",
        confirmLabelKey: "topology.deleteBinCta",
        toastKey: "topology.toasts.binDeleted",
        variant: "danger",
        titleParams: { address: target.canonicalAddress },
      };
  }
}

export interface TopologyConfirmDialogProps {
  readonly target: TopologyConfirmTarget | null;
  readonly onClose: () => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly onSuccess: (payload: {
    readonly toastMessage: string;
    readonly readinessWarningZoneType?: ZoneType;
  }) => void;
}

export function TopologyConfirmDialog({
  target,
  onClose,
  locale,
  warehouseId,
  onSuccess,
}: TopologyConfirmDialogProps) {
  const t = useTranslations();
  const [actionResult, setActionResult] = useState<TopologyActionResult<unknown>>({ ok: true });
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (target !== null) {
      setActionResult({ ok: true });
    }
  }, [target]);

  if (!target) {
    return (
      <ConfirmDialog
        open={false}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) onClose();
        }}
        title=""
        confirmLabel={t("common.confirm")}
        cancelLabel={t("common.cancel")}
      />
    );
  }

  const config = resolveTopologyConfirmModeConfig(target);

  function handleConfirm() {
    if (!target) return;
    startTransition(async () => {
      let result: TopologyActionResult<unknown>;
      if (target.kind === "deleteZone") {
        result = await deleteZoneAction({ locale, warehouseId, zoneId: target.zoneId });
      } else if (target.kind === "deactivateBin") {
        result = await deactivateBinAction({ locale, warehouseId, binId: target.binId });
      } else if (target.kind === "reactivateBin") {
        result = await reactivateBinAction({ locale, warehouseId, binId: target.binId });
      } else {
        result = await deleteBinAction({ locale, warehouseId, binId: target.binId });
      }

      if (!result.ok) {
        setActionResult(result);
        return;
      }

      onClose();
      onSuccess({
        toastMessage: t(config.toastKey),
        readinessWarningZoneType: result.readinessWarningZoneType,
      });
    });
  }

  return (
    <ConfirmDialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title={t(config.titleKey, config.titleParams)}
      description={t(config.descriptionKey)}
      confirmLabel={t(config.confirmLabelKey)}
      cancelLabel={t("common.cancel")}
      confirmVariant={config.variant}
      pending={isPending}
      onConfirm={handleConfirm}
    >
      {actionResult.errorKey ? (
        <ErrorAlert
          variant={
            actionResult.errorKey === "errors.reasons.topology_bin_frozen_blocked" ||
            actionResult.errorKey === "errors.reasons.topology_custom_bin_quota_exceeded" ||
            actionResult.errorKey === "errors.reasons.topology_sandbox_bin_quota_exceeded"
              ? "warning"
              : "error"
          }
          message={t(actionResult.errorKey, actionResult.errorParams)}
        />
      ) : null}
    </ConfirmDialog>
  );
}
