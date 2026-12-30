"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  BarcodeScanInput,
  Button,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import type { WarehouseTaskDirectoryItem } from "../application/ports";
import { PUTAWAY_OVERRIDE_REASON_CODES } from "../domain";
import {
  abortPutawayTaskAction,
  completePutawayTaskAction,
  overridePutawayTargetAction,
  pickupPutawayTaskAction,
} from "./actions";
import { mapTaskActionError } from "./task-error-mapper";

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
  const tInventory = useTranslations("inventory");
  const tScan = useTranslations("inventory.scan");
  const router = useRouter();

  const [sourceScanInput, setSourceScanInput] = useState("");
  const [targetScanInput, setTargetScanInput] = useState("");
  const [overrideBinId, setOverrideBinId] = useState(storageBins[0]?.id ?? "");
  const [overrideReasonCode, setOverrideReasonCode] = useState("");
  const [overrideExplanation, setOverrideExplanation] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function mapErrorMessage(errorCode?: string, errorReason?: string): string {
    return mapTaskActionError(
      (key) => t(key as "errors.GENERIC"),
      (key) => tInventory(key as "errors.skuWeightRequiredForBin"),
      errorCode,
      errorReason,
    );
  }

  function matchesBin(rawInput: string, binId: string | null, binAddress: string | null): boolean {
    const normalized = rawInput.trim().toLowerCase();
    if (!normalized || !binId) {
      return false;
    }
    return (
      normalized === binId.toLowerCase() ||
      (binAddress !== null && normalized === binAddress.toLowerCase())
    );
  }

  async function handlePickup(scannedValue?: string) {
    const raw = scannedValue ?? sourceScanInput;
    if (!matchesBin(raw, task.sourceBinId, task.sourceBinAddress)) {
      setErrorMessage(t("scanMismatch"));
      return;
    }
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await pickupPutawayTaskAction(warehouseId, task.id, task.sourceBinId);
      if (!result.ok) {
        setErrorMessage(
          mapErrorMessage(
            result.errorCode,
            "errorReason" in result ? result.errorReason : undefined,
          ),
        );
        if (result.errorCode === "LOCATION_FROZEN") {
          router.refresh();
        }
        return;
      }
      setToastMessage(t("pickup"));
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleOverride(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});
    setPending(true);
    try {
      const result = await overridePutawayTargetAction({
        warehouseId,
        taskId: task.id,
        targetBinId: overrideBinId,
        reasonCode: overrideReasonCode,
        reasonExplanation: overrideExplanation.trim() || null,
      });
      if (!result.ok) {
        if ("fieldErrors" in result && result.fieldErrors) {
          const localized: Record<string, string> = {};
          for (const [key, code] of Object.entries(result.fieldErrors)) {
            localized[key] = mapErrorMessage(code);
          }
          setFieldErrors(localized);
        }
        setErrorMessage(
          mapErrorMessage(
            result.errorCode,
            "errorReason" in result ? result.errorReason : undefined,
          ),
        );
        if (result.errorCode === "LOCATION_FROZEN") {
          router.refresh();
        }
        return;
      }
      setToastMessage(t("overrideTarget"));
      setOverrideReasonCode("");
      setOverrideExplanation("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleComplete(scannedValue?: string) {
    const raw = scannedValue ?? targetScanInput;
    if (!matchesBin(raw, task.targetBinId, task.targetBinAddress)) {
      setErrorMessage(t("scanMismatch"));
      return;
    }
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await completePutawayTaskAction(warehouseId, task.id, task.targetBinId);
      if (!result.ok) {
        setErrorMessage(
          mapErrorMessage(
            result.errorCode,
            "errorReason" in result ? result.errorReason : undefined,
          ),
        );
        if (result.errorCode === "LOCATION_FROZEN") {
          router.refresh();
        }
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/tasks`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleAbort() {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await abortPutawayTaskAction(warehouseId, task.id);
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
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--color-ink)]">
            {t("executionTitle")} — {task.skuCode}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {task.skuName} · {t("columns.quantity")}: {task.quantity}
          </p>
        </div>
        <Link
          href={`/${locale}/w/${warehouseId}/tasks`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("backToQueue")}
        </Link>
      </div>

      {task.needsTargetBin ? (
        <ErrorAlert variant="warning" message={t("needsTargetBinWarning")} />
      ) : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusBadge variant="info">{t(`statuses.${task.status}`)}</StatusBadge>
          <span>
            {t("sourceBinLabel")}: <strong>{task.sourceBinAddress}</strong>
          </span>
          <span>
            {t("targetBinLabel")}: <strong>{task.targetBinAddress ?? t("unassignedTarget")}</strong>
          </span>
        </div>

        {!task.pickedUpAt ? (
          <div className="space-y-3">
            <BarcodeScanInput
              label={t("scanSourceBinLabel")}
              placeholder={t("scanBinPlaceholder")}
              scanLabel={tScan("button")}
              cameraLabel={tScan("camera")}
              simulateLabel={tScan("simulate")}
              matchedLabel={(address) => tScan("matched", { address })}
              notFoundLabel={tScan("notFound")}
              options={[{ id: task.sourceBinId, label: task.sourceBinAddress }]}
              value={sourceScanInput}
              onSelectId={(id) => {
                setSourceScanInput(id);
                void handlePickup(id);
              }}
            />
            <Button type="button" disabled={pending} onClick={() => void handlePickup()}>
              {t("pickup")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <BarcodeScanInput
              label={t("scanTargetBinLabel")}
              placeholder={t("scanBinPlaceholder")}
              scanLabel={tScan("button")}
              cameraLabel={tScan("camera")}
              simulateLabel={tScan("simulate")}
              matchedLabel={(address) => tScan("matched", { address })}
              notFoundLabel={tScan("notFound")}
              options={
                task.targetBinId && task.targetBinAddress
                  ? [{ id: task.targetBinId, label: task.targetBinAddress }]
                  : []
              }
              value={targetScanInput}
              onSelectId={(id) => {
                setTargetScanInput(id);
                void handleComplete(id);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={pending || task.needsTargetBin || !task.targetBinId}
                onClick={() => void handleComplete()}
              >
                {t("complete")}
              </Button>
            </div>
          </div>
        )}

        <div className="border-t border-[var(--color-border)] pt-3">
          <Button type="button" variant="danger" disabled={pending} onClick={handleAbort}>
            {t("abort")}
          </Button>
        </div>
      </div>

      <form
        onSubmit={handleOverride}
        className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <h2 className="text-base font-semibold text-[var(--color-ink)]">{t("overrideTarget")}</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <SelectField
            label={t("overrideBinSelect")}
            value={overrideBinId}
            placeholderOption={t("selectBin")}
            error={fieldErrors.targetBinId}
            onChange={(event) => setOverrideBinId(event.target.value)}
            options={storageBins.map((bin) => ({ value: bin.id, label: bin.label }))}
          />
          <SelectField
            label={t("overrideReasonLabel")}
            value={overrideReasonCode}
            placeholderOption={t("selectReason")}
            error={fieldErrors.reasonCode}
            onChange={(event) => setOverrideReasonCode(event.target.value)}
            options={PUTAWAY_OVERRIDE_REASON_CODES.map((code) => ({
              value: code,
              label: t(`reasons.${code}`),
            }))}
          />
          <TextField
            label={t("reasonExplanationLabel")}
            value={overrideExplanation}
            error={fieldErrors.reasonExplanation}
            onChange={(event) => setOverrideExplanation(event.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {t("overrideTarget")}
        </Button>
      </form>

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
