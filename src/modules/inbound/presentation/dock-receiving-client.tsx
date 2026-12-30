"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LabelPrintDialog, parseStructuredBatchQrPayload } from "@/shared/labels";
import {
  BarcodeScanInput,
  Button,
  DataTable,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import {
  DISCREPANCY_REASON_CODES,
  RECEIPT_EXCEPTION_REASON_CODES,
  type ReceivingQualityStatus,
} from "../domain";
import type { AsnDetailView } from "../service";
import { confirmReceiptBatchAction, finishReceivingAsnAction } from "./actions";
import type { AsnPackagingOption } from "./asn-form-dialog";

export interface DockReceivingClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly asn: AsnDetailView;
  readonly receivingBins: readonly { readonly id: string; readonly label: string }[];
  readonly quarantineBins: readonly { readonly id: string; readonly label: string }[];
  readonly packagingOptions?: readonly AsnPackagingOption[];
  readonly warehouseLocalDate?: string;
}

export function shouldCaptureWedgeKeydown(tagName: string | undefined): boolean {
  const normalized = tagName?.toLowerCase();
  return normalized !== "input" && normalized !== "textarea" && normalized !== "select";
}

export function resolveDockScanInput(
  rawCode: string,
  lines: AsnDetailView["lines"],
  packagingOptions: readonly AsnPackagingOption[],
):
  | {
      readonly kind: "line";
      readonly lineId: string;
      readonly packagingId: string;
      readonly batchCode: string | null;
      readonly expiryDate: string | null;
    }
  | {
      readonly kind: "packaging";
      readonly lineId: string;
      readonly packagingId: string;
      readonly baseUomMultiplier: number;
    }
  | null {
  const code = rawCode.trim();
  if (!code) {
    return null;
  }
  const qrPayload = parseStructuredBatchQrPayload(code);
  const targetSkuCode = qrPayload?.skuCode ?? code;

  const matchedLine = lines.find(
    (line) =>
      line.skuCode === targetSkuCode ||
      line.barcode === targetSkuCode ||
      line.skuId === targetSkuCode,
  );
  if (matchedLine) {
    return {
      kind: "line",
      lineId: matchedLine.id,
      packagingId: matchedLine.skuPackagingId ?? "",
      batchCode: qrPayload?.batchCode ?? null,
      expiryDate: qrPayload?.expiryDate ?? null,
    };
  }

  const matchedPkg = packagingOptions.find(
    (pkg) => pkg.barcode === code && lines.some((line) => line.skuId === pkg.skuId),
  );
  if (matchedPkg) {
    const lineForPkg = lines.find((line) => line.skuId === matchedPkg.skuId);
    if (lineForPkg) {
      return {
        kind: "packaging",
        lineId: lineForPkg.id,
        packagingId: matchedPkg.id,
        baseUomMultiplier: matchedPkg.baseUomMultiplier,
      };
    }
  }
  return null;
}

export function DockReceivingClient({
  warehouseId,
  locale,
  asn,
  receivingBins,
  quarantineBins,
  packagingOptions = [],
  warehouseLocalDate,
}: DockReceivingClientProps) {
  const t = useTranslations("inbound");
  const tInventory = useTranslations("inventory");
  const tScan = useTranslations("inventory.scan");
  const router = useRouter();

  const [selectedLineId, setSelectedLineId] = useState(asn.lines[0]?.id ?? "");
  const [selectedPackagingId, setSelectedPackagingId] = useState(
    asn.lines[0]?.skuPackagingId ?? "",
  );
  const [batchCode, setBatchCode] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [qualityStatus, setQualityStatus] = useState<ReceivingQualityStatus>("good");
  const [targetBinId, setTargetBinId] = useState(receivingBins[0]?.id ?? "");
  const [quantityInput, setQuantityInput] = useState("1");
  const [reasonCode, setReasonCode] = useState("");
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [discrepancyReasonCode, setDiscrepancyReasonCode] = useState("");
  const [discrepancyExplanation, setDiscrepancyExplanation] = useState("");
  const [scanValue, setScanValue] = useState("");
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [lastSpawnedTask, setLastSpawnedTask] = useState<{
    readonly taskId: string;
    readonly needsTargetBin: boolean;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const isLocked = asn.status !== "in_receiving";
  const selectedLine = asn.lines.find((l) => l.id === selectedLineId) ?? asn.lines[0] ?? null;
  const linePackagings = useMemo(
    () => (selectedLine ? packagingOptions.filter((pkg) => pkg.skuId === selectedLine.skuId) : []),
    [packagingOptions, selectedLine],
  );

  // Clear stale batch fields when switching to a non-batch-tracked SKU.
  useEffect(() => {
    if (selectedLine && !selectedLine.isBatchTracked) {
      setBatchCode("");
      setExpiryDate("");
    }
  }, [selectedLine]);

  const totals = useMemo(() => {
    let expected = 0;
    let received = 0;
    let hasVariance = false;
    for (const line of asn.lines) {
      const lineReceived = line.goodQuantity + line.defectQuantity + line.quarantineQuantity;
      expected += line.expectedQuantity;
      received += lineReceived;
      if (lineReceived !== line.expectedQuantity) {
        hasVariance = true;
      }
    }
    return { expected, received, hasVariance };
  }, [asn.lines]);

  const handleBarcodeScan = useCallback(
    (rawCode: string): boolean => {
      const code = rawCode.trim();
      if (!code) {
        return false;
      }
      setScanFeedback(null);
      setErrorMessage(null);

      const resolved = resolveDockScanInput(code, asn.lines, packagingOptions);
      if (resolved?.kind === "line") {
        setSelectedLineId(resolved.lineId);
        setSelectedPackagingId(resolved.packagingId);
        if (resolved.batchCode) {
          setBatchCode(resolved.batchCode);
        }
        if (resolved.expiryDate) {
          setExpiryDate(resolved.expiryDate);
        }
        setScanValue("");
        return true;
      }

      if (resolved?.kind === "packaging") {
        setSelectedLineId(resolved.lineId);
        setSelectedPackagingId(resolved.packagingId);
        setQuantityInput(String(resolved.baseUomMultiplier));
        setScanValue("");
        return true;
      }

      setScanFeedback(t("skuNotOnAsn", { code }));
      return false;
    },
    [asn.lines, packagingOptions, t],
  );

  // Unfocused USB keyboard-wedge capture (AC-05) without interfering with active inputs.
  const wedgeBufferRef = useRef("");
  const lastKeyAtRef = useRef(0);
  useEffect(() => {
    if (isLocked) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (!shouldCaptureWedgeKeydown(target?.tagName)) {
        return;
      }
      const now = Date.now();
      if (now - lastKeyAtRef.current > 120) {
        wedgeBufferRef.current = "";
      }
      lastKeyAtRef.current = now;

      if (event.key === "Enter") {
        const buffered = wedgeBufferRef.current.trim();
        wedgeBufferRef.current = "";
        if (buffered.length >= 3) {
          handleBarcodeScan(buffered);
        }
        return;
      }
      if (event.key.length === 1) {
        wedgeBufferRef.current += event.key;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLocked, handleBarcodeScan]);

  function mapErrorMessage(errorCode?: string, errorReason?: string): string {
    if (errorReason === "SKU_WEIGHT_REQUIRED_FOR_BIN") {
      return tInventory("errors.skuWeightRequiredForBin");
    }
    if (errorReason === "BIN_WEIGHT_CAPACITY_EXCEEDED") {
      return tInventory("errors.binWeightCapacityExceeded");
    }
    if (errorReason === "BIN_DIMENSION_CAPACITY_EXCEEDED") {
      return tInventory("errors.binDimensionCapacityExceeded");
    }
    if (
      errorCode &&
      [
        "UNAUTHORIZED",
        "FORBIDDEN",
        "NOT_FOUND",
        "CONFLICT",
        "LOCATION_FROZEN",
        "INSUFFICIENT_STOCK",
        "RATE_LIMITED",
        "VALIDATION_ERROR",
      ].includes(errorCode)
    ) {
      return t(`errors.${errorCode}` as "errors.GENERIC");
    }
    return t("errors.GENERIC");
  }

  async function handleConfirmReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedLine || isLocked) {
      return;
    }
    setErrorMessage(null);
    setWarningMessage(null);
    setFieldErrors({});

    const todayLocal = warehouseLocalDate ?? new Intl.DateTimeFormat("en-CA").format(new Date());
    const isLocallyExpired =
      Boolean(selectedLine.isBatchTracked) &&
      Boolean(expiryDate.trim()) &&
      expiryDate.trim() < todayLocal;
    const isTargetingQuarantineBin = quarantineBins.some((b) => b.id === targetBinId);

    if ((qualityStatus !== "good" || isLocallyExpired) && !isTargetingQuarantineBin) {
      if (quarantineBins[0]) {
        setTargetBinId(quarantineBins[0].id);
      }
      if (isLocallyExpired && qualityStatus === "good") {
        setQualityStatus("quarantine");
      }
      setWarningMessage(t("autoQuarantinePrompt"));
      return;
    }

    setPending(true);
    try {
      const result = await confirmReceiptBatchAction({
        warehouseId,
        asnId: asn.id,
        asnLineId: selectedLine.id,
        idempotencyKey,
        skuPackagingId: selectedPackagingId || null,
        batchCode: selectedLine.isBatchTracked ? batchCode.trim() || null : null,
        expiryDate: selectedLine.isBatchTracked ? expiryDate.trim() || null : null,
        qualityStatus,
        targetBinId,
        quantity: Number(quantityInput),
        reasonCode: qualityStatus !== "good" ? reasonCode || null : null,
        reasonExplanation: qualityStatus !== "good" ? reasonExplanation.trim() || null : null,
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
        return;
      }

      if (result.data.receiptBatch.autoQuarantinedReason) {
        setWarningMessage(t("autoQuarantineWarning"));
      }
      if (result.data.spawnedTaskId) {
        setLastSpawnedTask({
          taskId: result.data.spawnedTaskId,
          needsTargetBin: result.data.needsTargetBin,
        });
      } else {
        setLastSpawnedTask(null);
      }
      setToastMessage(result.data.deduplicated ? t("receiptDeduplicated") : t("receiptConfirmed"));
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleFinishReceiving() {
    if (isLocked) {
      return;
    }
    setErrorMessage(null);
    setFieldErrors({});
    setPending(true);
    try {
      const result = await finishReceivingAsnAction({
        warehouseId,
        asnId: asn.id,
        discrepancyReasonCode: discrepancyReasonCode || null,
        discrepancyReasonExplanation: discrepancyExplanation.trim() || null,
      });
      if (!result.ok) {
        if ("fieldErrors" in result && result.fieldErrors) {
          const localized: Record<string, string> = {};
          for (const [key, code] of Object.entries(result.fieldErrors)) {
            localized[key] = mapErrorMessage(code);
          }
          setFieldErrors(localized);
        }
        setErrorMessage(mapErrorMessage(result.errorCode));
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/inbound`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const availableBins = qualityStatus === "good" ? receivingBins : quarantineBins;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--color-ink)]">
            {t("dockTitle")} — {asn.asnNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {asn.partnerName} · {t(`statuses.${asn.status}`)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={() => setLabelsOpen(true)}>
            {t("printLabels")}
          </Button>
          <Link
            href={`/${locale}/w/${warehouseId}/inbound`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("backToAsns")}
          </Link>
        </div>
      </div>

      {isLocked ? (
        <ErrorAlert
          variant="warning"
          message={t("asnLockedBanner", { status: t(`statuses.${asn.status}`) })}
        />
      ) : null}
      {warningMessage ? <ErrorAlert variant="warning" message={warningMessage} /> : null}
      {lastSpawnedTask ? (
        <div
          data-testid="spawned-putaway-task-banner"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm ${
            lastSpawnedTask.needsTargetBin
              ? "border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] text-[var(--color-warning)]"
              : "border-[var(--color-success)]/40 bg-[var(--color-success-surface)] text-[var(--color-success)]"
          }`}
        >
          <span>
            {lastSpawnedTask.needsTargetBin
              ? t("putawayTaskNeedsTargetBin")
              : t("putawayTaskCreated")}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/${locale}/w/${warehouseId}/tasks/${lastSpawnedTask.taskId}`}
              className="inline-flex min-h-9 items-center rounded-[var(--radius-sm)] border border-current px-3 py-1 font-medium hover:opacity-80"
            >
              {t("openPutawayTask")}
            </Link>
            <Link
              href={`/${locale}/w/${warehouseId}/tasks`}
              className="inline-flex min-h-9 items-center rounded-[var(--radius-sm)] border border-current/50 px-3 py-1 font-medium hover:opacity-80"
            >
              {t("openTasksQueue")}
            </Link>
          </div>
        </div>
      ) : null}
      {scanFeedback ? <ErrorAlert variant="warning" message={scanFeedback} /> : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <DataTable
        rows={asn.lines}
        getRowKey={(row) => row.id}
        columns={[
          {
            key: "sku",
            header: t("columns.sku"),
            renderCell: (row) => `${row.skuCode} — ${row.skuName}`,
          },
          {
            key: "expected",
            header: t("columns.expected"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.expectedQuantity}</span>,
          },
          {
            key: "good",
            header: t("columns.good"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.goodQuantity}</span>,
          },
          {
            key: "defect",
            header: t("columns.defect"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.defectQuantity}</span>,
          },
          {
            key: "quarantine",
            header: t("columns.quarantine"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.quarantineQuantity}</span>,
          },
          {
            key: "remain",
            header: t("columns.remain"),
            align: "right",
            renderCell: (row) => {
              const remain = Math.max(
                0,
                row.expectedQuantity -
                  row.goodQuantity -
                  row.defectQuantity -
                  row.quarantineQuantity,
              );
              return (
                <StatusBadge variant={remain === 0 ? "success" : "neutral"}>
                  <span className="tabular-nums">{remain}</span>
                </StatusBadge>
              );
            },
          },
        ]}
        renderMobileCard={(row) => {
          const remain = Math.max(
            0,
            row.expectedQuantity - row.goodQuantity - row.defectQuantity - row.quarantineQuantity,
          );
          return (
            <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">
              <div className="font-medium">
                {row.skuCode} — {row.skuName}
              </div>
              <div className="text-xs tabular-nums text-[var(--color-ink-muted)]">
                {t("columns.expected")}: {row.expectedQuantity} · {t("columns.good")}:{" "}
                {row.goodQuantity} · {t("columns.remain")}: {remain}
              </div>
            </div>
          );
        }}
      />

      <form
        onSubmit={handleConfirmReceipt}
        className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <BarcodeScanInput
            label={t("scanSkuOrPackaging")}
            placeholder={t("scanSkuPlaceholder")}
            scanLabel={tScan("button")}
            cameraLabel={tScan("camera")}
            simulateLabel={tScan("simulate")}
            matchedLabel={(address) => t("scanSkuMatched", { address })}
            notFoundLabel={t("scanSkuNotFound")}
            options={[
              ...asn.lines.map((l) => ({
                id: l.barcode ?? l.skuCode,
                label: `${l.skuCode} — ${l.skuName}`,
              })),
              ...packagingOptions
                .filter((pkg) => pkg.barcode && asn.lines.some((l) => l.skuId === pkg.skuId))
                .map((pkg) => ({
                  id: pkg.barcode as string,
                  label: `${pkg.label} (${pkg.barcode})`,
                })),
            ]}
            value={scanValue}
            onSelectId={(id) => {
              if (!isLocked) {
                setScanValue(id);
                handleBarcodeScan(id);
              }
            }}
            onRawScan={(raw) => {
              if (isLocked) {
                return false;
              }
              return handleBarcodeScan(raw);
            }}
          />
          <BarcodeScanInput
            label={t("targetBinLabel")}
            placeholder={t("scanBinPlaceholder")}
            scanLabel={tScan("button")}
            cameraLabel={tScan("camera")}
            simulateLabel={tScan("simulate")}
            matchedLabel={(address) => tScan("matched", { address })}
            notFoundLabel={tScan("notFound")}
            options={availableBins.map((b) => ({ id: b.id, label: b.label }))}
            value={targetBinId}
            onSelectId={(id) => {
              if (!isLocked) {
                setTargetBinId(id);
              }
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <SelectField
            label={t("asnLineLabel")}
            value={selectedLineId}
            disabled={isLocked}
            onChange={(event) => {
              const nextLine = asn.lines.find((line) => line.id === event.target.value);
              setSelectedLineId(event.target.value);
              setSelectedPackagingId(nextLine?.skuPackagingId ?? "");
            }}
            options={asn.lines.map((l) => ({
              value: l.id,
              label: `${l.skuCode} — ${l.skuName}`,
            }))}
          />
          <SelectField
            label={t("packagingLabel")}
            value={selectedPackagingId}
            disabled={isLocked}
            error={fieldErrors.skuPackagingId}
            onChange={(event) => {
              const pkgId = event.target.value;
              setSelectedPackagingId(pkgId);
              const pkg = linePackagings.find((item) => item.id === pkgId);
              if (pkg) {
                setQuantityInput(String(pkg.baseUomMultiplier));
              }
            }}
            options={[
              { value: "", label: t("baseUomOption") },
              ...linePackagings.map((pkg) => ({
                value: pkg.id,
                label: `${pkg.label} (x${pkg.baseUomMultiplier})`,
              })),
            ]}
          />
          <TextField
            label={t("batchCodeLabel")}
            value={batchCode}
            disabled={isLocked || !selectedLine?.isBatchTracked}
            error={fieldErrors.batchCode}
            onChange={(event) => setBatchCode(event.target.value)}
          />
          <TextField
            label={t("expiryDateLabel")}
            type="date"
            value={expiryDate}
            disabled={isLocked || !selectedLine?.isBatchTracked}
            error={fieldErrors.expiryDate}
            onChange={(event) => setExpiryDate(event.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <SelectField
            label={t("qualityStatusLabel")}
            value={qualityStatus}
            disabled={isLocked}
            onChange={(event) => {
              const next = event.target.value as ReceivingQualityStatus;
              setQualityStatus(next);
              const nextBins = next === "good" ? receivingBins : quarantineBins;
              setTargetBinId(nextBins[0]?.id ?? "");
            }}
            options={[
              { value: "good", label: t("quality.good") },
              { value: "defect", label: t("quality.defect") },
              { value: "quarantine", label: t("quality.quarantine") },
            ]}
          />
          <SelectField
            label={t("targetBinLabel")}
            value={targetBinId}
            placeholderOption={t("selectBin")}
            disabled={isLocked}
            error={fieldErrors.targetBinId}
            onChange={(event) => setTargetBinId(event.target.value)}
            options={availableBins.map((b) => ({ value: b.id, label: b.label }))}
          />
          <TextField
            label={t("quantity")}
            type="number"
            min={1}
            value={quantityInput}
            disabled={isLocked}
            error={fieldErrors.quantity}
            onChange={(event) => setQuantityInput(event.target.value)}
          />
        </div>

        {qualityStatus !== "good" ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SelectField
              label={t("reasonCodeLabel")}
              value={reasonCode}
              placeholderOption={t("selectReason")}
              disabled={isLocked}
              error={fieldErrors.reasonCode}
              onChange={(event) => setReasonCode(event.target.value)}
              options={RECEIPT_EXCEPTION_REASON_CODES.map((code) => ({
                value: code,
                label: t(`reasons.${code}`),
              }))}
            />
            <TextField
              label={t("reasonExplanationLabel")}
              value={reasonExplanation}
              disabled={isLocked}
              error={fieldErrors.reasonExplanation}
              onChange={(event) => setReasonExplanation(event.target.value)}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="submit" disabled={pending || !selectedLine || isLocked}>
            {t("confirmReceipt")}
          </Button>
        </div>
      </form>

      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("finishReceiving")}
          </h2>
          <span className="text-sm tabular-nums text-[var(--color-ink-muted)]">
            {t("discrepancySummary", { received: totals.received, expected: totals.expected })}
          </span>
        </div>
        {totals.hasVariance ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SelectField
              label={t("discrepancyReasonLabel")}
              value={discrepancyReasonCode}
              placeholderOption={t("selectReason")}
              disabled={isLocked}
              error={fieldErrors.discrepancyReasonCode}
              onChange={(event) => setDiscrepancyReasonCode(event.target.value)}
              options={DISCREPANCY_REASON_CODES.map((code) => ({
                value: code,
                label: t(`reasons.${code}`),
              }))}
            />
            <TextField
              label={t("reasonExplanationLabel")}
              value={discrepancyExplanation}
              disabled={isLocked}
              error={fieldErrors.reasonExplanation}
              onChange={(event) => setDiscrepancyExplanation(event.target.value)}
            />
          </div>
        ) : null}
        <div className="flex justify-end">
          <Button
            type="button"
            variant="secondary"
            disabled={pending || isLocked}
            onClick={handleFinishReceiving}
          >
            {t("finishReceiving")}
          </Button>
        </div>
      </div>

      <LabelPrintDialog
        open={labelsOpen}
        onOpenChange={setLabelsOpen}
        warehouseId={warehouseId}
        items={asn.lines.map((l) => ({
          kind: "sku",
          code: l.skuCode,
          title: l.skuName,
          barcode: l.barcode,
          batchCode: batchCode || null,
          expiryDate: expiryDate || null,
          copies: 1,
        }))}
      />

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
