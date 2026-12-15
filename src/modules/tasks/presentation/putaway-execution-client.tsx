"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  BarcodeScanInput,
  Button,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import { PUTAWAY_OVERRIDE_REASON_CODES } from "../domain";
import type { WarehouseTaskDirectoryItem } from "../infrastructure";
import {
  abortPutawayTaskAction,
  completePutawayTaskAction,
  overridePutawayTargetAction,
  pickupPutawayTaskAction,
} from "./actions";

export interface PutawayExecutionClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly task: WarehouseTaskDirectoryItem;
  readonly storageBins: readonly { readonly id: string; readonly label: string }[];
}

export function PutawayExecutionClient({
  warehouseId,
  locale,
  task,
  storageBins,
}: PutawayExecutionClientProps) {
  const t = useTranslations("tasks");
  const router = useRouter();

  const [scannedSourceBinId, setScannedSourceBinId] = useState(task.sourceBinId);
  const [scannedTargetBinId, setScannedTargetBinId] = useState(
    task.targetBinId ?? storageBins[0]?.id ?? "",
  );
  const [overrideReasonCode, setOverrideReasonCode] = useState<string>(
    PUTAWAY_OVERRIDE_REASON_CODES[0],
  );
  const [overrideExplanation, setOverrideExplanation] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  async function handlePickup(): Promise<void> {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await pickupPutawayTaskAction(warehouseId, task.id);
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Pickup failed.");
        return;
      }
      setToastMessage("Stock picked up into virtual cart.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleOverride(): Promise<void> {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await overridePutawayTargetAction({
        warehouseId,
        taskId: task.id,
        targetBinId: scannedTargetBinId,
        reasonCode: overrideReasonCode,
        reasonExplanation: overrideExplanation.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Target override failed.");
        return;
      }
      setToastMessage("Target bin updated.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleComplete(): Promise<void> {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await completePutawayTaskAction(warehouseId, task.id);
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Completion failed.");
        return;
      }
      setToastMessage("Putaway task completed.");
      router.push(`/${locale}/w/${warehouseId}/tasks`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleAbort(): Promise<void> {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await abortPutawayTaskAction(warehouseId, task.id);
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Abort failed.");
        return;
      }
      setToastMessage("Task aborted and re-queued.");
      router.push(`/${locale}/w/${warehouseId}/tasks`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            Putaway Task — {task.skuCode} ({task.quantity} units)
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {task.sourceBinAddress} -&gt; {task.targetBinAddress ?? "Needs Target Bin"}
          </p>
        </div>
        <StatusBadge variant={task.needsTargetBin ? "warning" : "info"}>{task.status}</StatusBadge>
      </div>

      {task.needsTargetBin ? (
        <ErrorAlert
          variant="warning"
          message="No suggested Storage Bin is currently assigned (Needs Target Bin). Select a valid Storage Bin via Manual Override with a Reason Code."
        />
      ) : null}

      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
        {task.pickedUpAt === null ? (
          <>
            <BarcodeScanInput
              label="Scan Source Bin"
              placeholder={task.sourceBinAddress}
              scanLabel="Scan"
              cameraLabel="Camera"
              simulateLabel="Simulate Scan"
              matchedLabel={(addr) => `Matched: ${addr}`}
              notFoundLabel="Source bin mismatch"
              options={[{ id: task.sourceBinId, label: task.sourceBinAddress }]}
              value={scannedSourceBinId}
              onSelectId={setScannedSourceBinId}
            />
            <Button type="button" variant="primary" disabled={pending} onClick={handlePickup}>
              {t("pickup")}
            </Button>
          </>
        ) : (
          <>
            <BarcodeScanInput
              label="Scan Target Storage Bin"
              placeholder={task.targetBinAddress ?? "Scan storage bin..."}
              scanLabel="Scan"
              cameraLabel="Camera"
              simulateLabel="Simulate Scan"
              matchedLabel={(addr) => `Target: ${addr}`}
              notFoundLabel="Storage bin not found"
              options={storageBins}
              value={scannedTargetBinId}
              onSelectId={setScannedTargetBinId}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                label="Override Reason Code (if changing target)"
                value={overrideReasonCode}
                onChange={(event) => setOverrideReasonCode(event.target.value)}
                options={PUTAWAY_OVERRIDE_REASON_CODES.map((code) => ({
                  value: code,
                  label: code,
                }))}
              />
              {overrideReasonCode === "other" ? (
                <TextField
                  label="Override Explanation"
                  value={overrideExplanation}
                  onChange={(event) => setOverrideExplanation(event.target.value)}
                />
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={pending || !scannedTargetBinId}
                onClick={handleOverride}
              >
                {t("overrideTarget")}
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={pending || task.needsTargetBin}
                onClick={handleComplete}
              >
                {t("complete")}
              </Button>
            </div>
          </>
        )}

        <div className="border-t border-[var(--color-border)] pt-3">
          <Button type="button" variant="danger" disabled={pending} onClick={handleAbort}>
            {t("abort")}
          </Button>
        </div>
      </div>

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
