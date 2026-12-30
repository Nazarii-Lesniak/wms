"use client";

import { AlertTriangle, CheckCircle2, RotateCcw, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  BarcodeScanInput,
  Button,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextAreaField,
} from "@/shared/ui";
import type { WarehouseTaskDirectoryItem } from "../application/ports";
import { PUTAWAY_OVERRIDE_REASON_CODES } from "../domain";
import {
  abortPutbackTaskAction,
  completePutbackTaskAction,
  overridePutawayTargetAction,
  pickupPutbackTaskAction,
} from "./actions";
import { mapTaskActionError } from "./task-error-mapper";

export interface PutbackTerminalProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly task: WarehouseTaskDirectoryItem;
  readonly storageBins: readonly { readonly id: string; readonly label: string }[];
}

export function PutbackTerminal({ warehouseId, locale, task, storageBins }: PutbackTerminalProps) {
  const t = useTranslations("outbound");
  const tTasks = useTranslations("tasks");
  const tInventory = useTranslations("inventory");
  const router = useRouter();

  function mapErrorMessage(errorCode?: string, errorReason?: string): string {
    return mapTaskActionError(
      (key) => tTasks(key as "errors.GENERIC"),
      (key) => tInventory(key as "errors.skuWeightRequiredForBin"),
      errorCode,
      errorReason,
    );
  }

  const isCartOrigin = task.sourceOrigin === "outbound_cancel_cart";
  const isPickedUp = isCartOrigin || Boolean(task.pickedUpAt);
  const [scannedSourceBinId, setScannedSourceBinId] = useState<string>("");
  const [scannedTargetBinId, setScannedTargetBinId] = useState<string>("");
  const [showOverride, setShowOverride] = useState<boolean>(task.needsTargetBin);
  const [targetBinId, setTargetBinId] = useState<string>(
    task.targetBinId ?? storageBins[0]?.id ?? "",
  );
  const [reasonCode, setReasonCode] = useState<string>(
    PUTAWAY_OVERRIDE_REASON_CODES[0] ?? "damaged_rack",
  );
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handlePickup() {
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await pickupPutbackTaskAction(
        warehouseId,
        task.id,
        scannedSourceBinId ? { scannedSourceBinId } : undefined,
      );
      if (!result.ok) {
        setErrorMessage(
          mapErrorMessage(
            result.errorCode,
            "errorReason" in result ? result.errorReason : undefined,
          ),
        );
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleOverrideTarget() {
    if (!targetBinId) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await overridePutawayTargetAction({
        warehouseId,
        taskId: task.id,
        targetBinId,
        reasonCode,
        reasonExplanation: reasonExplanation.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(
          mapErrorMessage(
            result.errorCode,
            "errorReason" in result ? result.errorReason : undefined,
          ),
        );
        return;
      }
      setShowOverride(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleComplete() {
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await completePutbackTaskAction(warehouseId, task.id);
      if (!result.ok) {
        setErrorMessage(
          mapErrorMessage(
            result.errorCode,
            "errorReason" in result ? result.errorReason : undefined,
          ),
        );
        return;
      }
      if (result.data.promotedTask) {
        router.push(`/${locale}/w/${warehouseId}/tasks/${result.data.promotedTask.id}/putback`);
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/tasks`);
    } finally {
      setPending(false);
    }
  }

  async function handleAbort() {
    if (isCartOrigin) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await abortPutbackTaskAction(warehouseId, task.id);
      if (!result.ok) {
        setErrorMessage(
          mapErrorMessage(
            result.errorCode,
            "errorReason" in result ? result.errorReason : undefined,
          ),
        );
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/tasks`);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("putback.title")} — {task.outboundOrderNumber ?? task.skuCode}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("putback.subtitle")}</p>
        </div>
        <StatusBadge variant={task.needsTargetBin ? "warning" : "info"}>
          {tTasks(`statuses.${task.status}` as "statuses.open")}
        </StatusBadge>
      </div>

      {errorMessage ? <ErrorAlert message={errorMessage} /> : null}

      <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 text-sm">
        <div>
          <span className="font-mono font-semibold">{task.skuCode}</span> — {task.skuName} (
          {task.quantity})
        </div>
        <div className="text-xs text-[var(--color-ink-muted)]">
          {task.sourceBinAddress} → {task.targetBinAddress ?? t("putback.needsTargetBinBadge")}
        </div>
      </div>

      {!isPickedUp && task.sourceBinId ? (
        <BarcodeScanInput
          label={t("putback.scanSourceBinLabel")}
          placeholder={task.sourceBinAddress}
          scanLabel={t("putback.pickupCart")}
          cameraLabel="QR"
          simulateLabel={t("putback.scanSourceBinLabel")}
          matchedLabel={(label) => label}
          notFoundLabel={tTasks("scanMismatch")}
          options={[{ id: task.sourceBinId, label: task.sourceBinAddress }]}
          value={scannedSourceBinId}
          onSelectId={setScannedSourceBinId}
        />
      ) : null}

      {isPickedUp && task.targetBinId && !task.needsTargetBin ? (
        <BarcodeScanInput
          label={t("putback.scanTargetBinLabel")}
          placeholder={task.targetBinAddress ?? ""}
          scanLabel={t("putback.completePutback")}
          cameraLabel="QR"
          simulateLabel={t("putback.scanTargetBinLabel")}
          matchedLabel={(label) => label}
          notFoundLabel={tTasks("scanMismatch")}
          options={[{ id: task.targetBinId, label: task.targetBinAddress ?? task.targetBinId }]}
          value={scannedTargetBinId}
          onSelectId={setScannedTargetBinId}
        />
      ) : null}

      {showOverride ? (
        <div
          data-testid="override-target-bin-section"
          className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] p-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-warning)]">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>{t("putback.needsTargetBinBadge")}</span>
          </div>
          <SelectField
            label={t("putback.targetBinLabel")}
            value={targetBinId}
            onChange={(event) => setTargetBinId(event.target.value)}
            options={storageBins.map((bin) => ({ value: bin.id, label: bin.label }))}
            className="min-h-11"
          />
          <SelectField
            label={t("putback.reasonLabel")}
            value={reasonCode}
            onChange={(event) => setReasonCode(event.target.value)}
            options={PUTAWAY_OVERRIDE_REASON_CODES.map((code) => ({
              value: code,
              label: tTasks(`reasons.${code}` as "reasons.other"),
            }))}
            className="min-h-11"
          />
          <TextAreaField
            label={t("supervisor.notesLabel")}
            value={reasonExplanation}
            onChange={(event) => setReasonExplanation(event.target.value)}
            rows={2}
          />
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            disabled={pending || !targetBinId}
            onClick={() => void handleOverrideTarget()}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{t("putback.overrideButton")}</span>
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          onClick={() => setShowOverride(true)}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>{tTasks("overrideTarget")}</span>
        </Button>
      )}

      <div className="flex flex-wrap gap-2">
        {!isPickedUp ? (
          <Button
            type="button"
            className="min-h-11"
            data-testid="pickup-putback-button"
            disabled={pending}
            onClick={() => void handlePickup()}
          >
            <span>{t("putback.pickupCart")}</span>
          </Button>
        ) : (
          <Button
            type="button"
            className="min-h-11"
            data-testid="complete-putback-button"
            disabled={pending || task.needsTargetBin}
            onClick={() => void handleComplete()}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{t("putback.completePutback")}</span>
          </Button>
        )}

        {!isCartOrigin ? (
          <Button
            type="button"
            variant="danger"
            className="min-h-11"
            data-testid="abort-putback-button"
            disabled={pending}
            onClick={() => void handleAbort()}
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            <span>{t("putback.abortPutback")}</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
