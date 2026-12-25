"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import {
  BarcodeScanInput,
  Button,
  CheckboxField,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
  Toast,
} from "@/shared/ui";
import { UNMATCHED_FINDING_KINDS, type UnmatchedFindingKind } from "../domain";
import { submitBlindCountAction } from "./actions";
import {
  type BlindCountDraftLine,
  type BlindCountDraftUnmatchedFinding,
  clearBlindCountDraft,
  loadBlindCountDraft,
  saveBlindCountDraft,
} from "./blind-count-draft-store";
import { resolveAuditError } from "./error-mapping";

export function verifyAssignedBinScan(rawCode: string, expectedCanonicalAddress: string): boolean {
  const normalizedScan = rawCode.trim().toUpperCase();
  const normalizedExpected = expectedCanonicalAddress.trim().toUpperCase();
  return normalizedScan.length > 0 && normalizedScan === normalizedExpected;
}

export function computeBaseUomConversionPreview(
  quantity: number,
  packagingMultiplier: number,
): number | null {
  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    !Number.isFinite(packagingMultiplier) ||
    packagingMultiplier < 1
  ) {
    return null;
  }
  return quantity * packagingMultiplier;
}

export function parseBlindScanCode(
  rawCode: string,
):
  | { readonly kind: "structured_qr"; readonly skuCode: string; readonly batchCode: string }
  | { readonly kind: "plain_sku"; readonly skuCode: string; readonly batchCode: null } {
  const trimmed = rawCode.trim();
  if (trimmed.startsWith("WMS|")) {
    const parts = trimmed.split("|");
    if (parts.length >= 3 && parts[1] && parts[2]) {
      return { kind: "structured_qr", skuCode: parts[1].trim(), batchCode: parts[2].trim() };
    }
  }
  return { kind: "plain_sku", skuCode: trimmed, batchCode: null };
}

export function validateBlindCountLineInput(input: {
  readonly quantity: number;
  readonly trackBatches: boolean;
  readonly batchId: string | null;
}):
  | { readonly ok: true }
  | { readonly ok: false; readonly messageKey: string; readonly message: string } {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return {
      ok: false,
      messageKey: "audit.validation.countQuantityMin",
      message: "Quantity must be an integer of at least 1.",
    };
  }
  if (input.trackBatches && !input.batchId?.trim()) {
    return {
      ok: false,
      messageKey: "audit.validation.countBatchRequired",
      message: "Batch is required for batch-tracked SKUs (use Unmatched Finding if unrecognized).",
    };
  }
  return { ok: true };
}

export function validateBlindCountSubmit(input: {
  readonly confirmedEmptyBin: boolean;
  readonly countedLines: readonly BlindCountDraftLine[];
  readonly unmatchedFindings: readonly BlindCountDraftUnmatchedFinding[];
}):
  | { readonly ok: true }
  | { readonly ok: false; readonly messageKey: string; readonly message: string } {
  if (
    input.countedLines.length === 0 &&
    input.unmatchedFindings.length === 0 &&
    !input.confirmedEmptyBin
  ) {
    return {
      ok: false,
      messageKey: "audit.validation.emptyBinConfirmRequired",
      message: "Confirm the empty-Bin declaration before submitting zero scanned lines.",
    };
  }
  return { ok: true };
}

export function removeDraftUnmatchedFinding(
  findings: readonly BlindCountDraftUnmatchedFinding[],
  indexToRemove: number,
): BlindCountDraftUnmatchedFinding[] {
  return findings.filter((_, index) => index !== indexToRemove);
}

export interface BlindCountCatalogOption {
  readonly id: string;
  readonly skuCode: string;
  readonly name: string;
  readonly baseUom: string;
  readonly barcode: string | null;
  readonly trackBatches: boolean;
  readonly packagings?: readonly {
    readonly id: string;
    readonly name: string;
    readonly baseUomMultiplier: number;
  }[];
}

export interface BlindCountTerminalClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly taskId: string;
  readonly claimToken: string;
  readonly binCanonicalAddress: string;
  readonly sameAuditorRecountBadge: boolean;
  readonly catalogItems: readonly BlindCountCatalogOption[];
}

export function BlindCountTerminalClient({
  warehouseId,
  locale,
  taskId,
  claimToken,
  binCanonicalAddress,
  sameAuditorRecountBadge,
  catalogItems,
}: BlindCountTerminalClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [binScanVerified, setBinScanVerified] = useState(false);
  const [selectedSkuId, setSelectedSkuId] = useState(catalogItems[0]?.id ?? "");
  const [selectedPackagingId, setSelectedPackagingId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [quantity, setQuantity] = useState("1");

  const [confirmedEmptyBin, setConfirmedEmptyBin] = useState(false);
  const [countedLines, setCountedLines] = useState<readonly BlindCountDraftLine[]>([]);
  const [unmatchedFindings, setUnmatchedFindings] = useState<
    readonly BlindCountDraftUnmatchedFinding[]
  >([]);

  const [findingKind, setFindingKind] = useState<UnmatchedFindingKind>("defect_in_storage");
  const [findingSkuCode, setFindingSkuCode] = useState("");
  const [findingBatchCode, setFindingBatchCode] = useState("");
  const [findingQuantity, setFindingQuantity] = useState("1");
  const [findingNote, setFindingNote] = useState("");

  useEffect(() => {
    const draft = loadBlindCountDraft(warehouseId, taskId, claimToken);
    setConfirmedEmptyBin(draft.confirmedEmptyBin);
    setCountedLines(draft.countedLines);
    setUnmatchedFindings(draft.unmatchedFindings);
  }, [warehouseId, taskId, claimToken]);

  const persistDraft = (
    nextEmpty: boolean,
    nextLines: readonly BlindCountDraftLine[],
    nextFindings: readonly BlindCountDraftUnmatchedFinding[],
  ) => {
    saveBlindCountDraft(warehouseId, taskId, claimToken, {
      confirmedEmptyBin: nextEmpty,
      countedLines: nextLines,
      unmatchedFindings: nextFindings,
    });
  };

  const selectedSku = catalogItems.find((item) => item.id === selectedSkuId);
  const selectedPackaging = selectedSku?.packagings?.find((pkg) => pkg.id === selectedPackagingId);
  const packagingMultiplier = selectedPackaging?.baseUomMultiplier ?? 1;
  const baseUomTotalPreview = computeBaseUomConversionPreview(
    Number(quantity),
    packagingMultiplier,
  );

  const handleBinBarcodeScan = (rawCode: string): boolean => {
    setErrorMsg(null);
    if (!verifyAssignedBinScan(rawCode, binCanonicalAddress)) {
      setBinScanVerified(false);
      setErrorMsg(t("audit.recounts.binMismatchError"));
      return false;
    }
    setBinScanVerified(true);
    return true;
  };

  const handleBarcodeScan = (rawCode: string): boolean => {
    const parsed = parseBlindScanCode(rawCode);
    const matchedSku = catalogItems.find(
      (item) => item.skuCode === parsed.skuCode || item.barcode === parsed.skuCode,
    );
    if (!matchedSku) {
      return false;
    }
    setSelectedSkuId(matchedSku.id);
    setSelectedPackagingId("");
    if (parsed.batchCode) {
      setBatchId(parsed.batchCode);
    }
    return true;
  };

  const handleAddLine = () => {
    setErrorMsg(null);
    const sku = catalogItems.find((item) => item.id === selectedSkuId);
    if (!sku) {
      setErrorMsg(t("audit.recounts.notFoundLabel"));
      return;
    }
    const parsedQty = Number(quantity);
    const check = validateBlindCountLineInput({
      quantity: parsedQty,
      trackBatches: sku.trackBatches,
      batchId: batchId.trim() || null,
    });
    if (!check.ok) {
      setErrorMsg(t(check.messageKey));
      return;
    }

    const nextLines: BlindCountDraftLine[] = [
      ...countedLines,
      {
        skuId: sku.id,
        skuPackagingId: selectedPackagingId || null,
        batchId: batchId.trim() || null,
        qualityStatus: "good",
        quantity: parsedQty,
      },
    ];
    setCountedLines(nextLines);
    setConfirmedEmptyBin(false);
    persistDraft(false, nextLines, unmatchedFindings);
  };

  const handleAddUnmatched = () => {
    setErrorMsg(null);
    const parsedQty = Number(findingQuantity);
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || !findingSkuCode.trim()) {
      setErrorMsg(t("audit.validation.unmatchedFindingInvalid"));
      return;
    }
    const nextFindings: BlindCountDraftUnmatchedFinding[] = [
      ...unmatchedFindings,
      {
        findingKind,
        scannedSkuCode: findingSkuCode.trim(),
        scannedBatchCode: findingBatchCode.trim() || null,
        quantity: parsedQty,
        note: findingNote.trim() || null,
      },
    ];
    setUnmatchedFindings(nextFindings);
    setFindingSkuCode("");
    setFindingBatchCode("");
    setFindingNote("");
    setConfirmedEmptyBin(false);
    persistDraft(false, countedLines, nextFindings);
  };

  const handleSubmit = () => {
    setErrorMsg(null);
    const check = validateBlindCountSubmit({
      confirmedEmptyBin,
      countedLines,
      unmatchedFindings,
    });
    if (!check.ok) {
      setErrorMsg(t(check.messageKey));
      return;
    }

    startTransition(async () => {
      const res = await submitBlindCountAction(warehouseId, taskId, {
        claimToken,
        confirmedEmptyBin,
        countedLines,
        unmatchedFindings,
      });
      if (!res.ok) {
        const resolved = resolveAuditError(res.error);
        if (resolved.errorKey === "audit.errors.staleClaimToken") {
          clearBlindCountDraft(warehouseId, taskId, claimToken);
          setCountedLines([]);
          setUnmatchedFindings([]);
          setConfirmedEmptyBin(false);
        }
        setErrorMsg(resolved.message);
        return;
      }

      clearBlindCountDraft(warehouseId, taskId, claimToken);
      setToastMsg(t("audit.recounts.submittedToast"));
      router.push(`/${locale}/w/${warehouseId}/audit/recounts`);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={`/${locale}/w/${warehouseId}/audit/recounts`}
            className="text-sm text-[var(--color-primary)] hover:underline"
          >
            ← {t("audit.recounts.title")}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-semibold text-[var(--color-ink)]">
              {binCanonicalAddress}
            </h1>
            {binScanVerified ? (
              <StatusBadge variant="success">{t("audit.recounts.binVerifiedBadge")}</StatusBadge>
            ) : null}
            {sameAuditorRecountBadge ? (
              <StatusBadge variant="warning">{t("audit.recounts.sameAuditorBadge")}</StatusBadge>
            ) : null}
          </div>
        </div>
      </div>

      {errorMsg ? <ErrorAlert variant="error" message={errorMsg} /> : null}
      {toastMsg ? (
        <Toast variant="success" message={toastMsg} onDismiss={() => setToastMsg(null)} />
      ) : null}

      <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <BarcodeScanInput
          label={t("audit.recounts.scanBinPrompt")}
          placeholder={binCanonicalAddress}
          scanLabel={t("audit.common.scan")}
          cameraLabel={t("audit.common.camera")}
          simulateLabel={t("audit.recounts.simulateScan")}
          matchedLabel={(address) => t("audit.recounts.matchedLabel", { address })}
          notFoundLabel={t("audit.recounts.binMismatchError")}
          options={[{ id: binCanonicalAddress, label: binCanonicalAddress }]}
          value={binScanVerified ? binCanonicalAddress : ""}
          onSelectId={(id) => {
            handleBinBarcodeScan(id);
          }}
          onRawScan={handleBinBarcodeScan}
        />

        <BarcodeScanInput
          label={t("audit.recounts.scanSkuPrompt")}
          placeholder={catalogItems[0]?.skuCode ?? "SKU"}
          scanLabel={t("audit.common.scan")}
          cameraLabel={t("audit.common.camera")}
          simulateLabel={t("audit.recounts.simulateScan")}
          matchedLabel={(address) => t("audit.recounts.matchedLabel", { address })}
          notFoundLabel={t("audit.recounts.notFoundLabel")}
          options={catalogItems.map((item) => ({
            id: item.id,
            label: `${item.skuCode} — ${item.name}`,
          }))}
          value={selectedSkuId}
          onSelectId={(id) => {
            setSelectedSkuId(id);
            setSelectedPackagingId("");
          }}
          onRawScan={handleBarcodeScan}
        />

        <div className="grid gap-3 md:grid-cols-4">
          <SelectField
            label={t("audit.recounts.skuCatalogLabel")}
            value={selectedSkuId}
            options={catalogItems.map((item) => ({
              value: item.id,
              label: `${item.skuCode} — ${item.name} (${item.baseUom})`,
            }))}
            onChange={(event) => {
              setSelectedSkuId(event.target.value);
              setSelectedPackagingId("");
            }}
          />
          <SelectField
            label={t("audit.recounts.packagingLabel")}
            value={selectedPackagingId}
            options={[
              { value: "", label: t("audit.recounts.baseUomOption") },
              ...(selectedSku?.packagings ?? []).map((pkg) => ({
                value: pkg.id,
                label: `${pkg.name} (×${pkg.baseUomMultiplier})`,
              })),
            ]}
            onChange={(event) => setSelectedPackagingId(event.target.value)}
          />
          <TextField
            label={t("audit.recounts.batchManualLabel")}
            value={batchId}
            onChange={(event) => setBatchId(event.target.value)}
          />
          <TextField
            label={t("audit.common.quantity")}
            type="number"
            min={1}
            step={1}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>

        {selectedSku && baseUomTotalPreview !== null ? (
          <p className="text-xs font-medium text-[var(--color-ink-muted)]">
            {t("audit.recounts.baseUomPreview", {
              total: baseUomTotalPreview,
              uom: selectedSku.baseUom,
            })}
          </p>
        ) : null}

        <Button type="button" variant="secondary" className="min-h-11" onClick={handleAddLine}>
          {t("audit.recounts.addLineButton")}
        </Button>

        {countedLines.length > 0 ? (
          <ul className="space-y-2 text-sm">
            {countedLines.map((line, index) => (
              <li
                key={`${line.skuId}-${line.skuPackagingId ?? "base"}-${line.batchId ?? "none"}-${line.qualityStatus}-${line.quantity}`}
                className="flex items-center justify-between rounded border border-[var(--color-border)] px-3 py-2"
              >
                <span>
                  SKU {line.skuId.slice(0, 8)} · {t("audit.common.quantity")}: {line.quantity}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11"
                  onClick={() => {
                    const nextLines = countedLines.filter((_, i) => i !== index);
                    setCountedLines(nextLines);
                    persistDraft(confirmedEmptyBin, nextLines, unmatchedFindings);
                  }}
                >
                  {t("audit.common.remove")}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("audit.recounts.addUnmatchedFinding")}
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          <SelectField
            label={t("audit.recounts.findingKindLabel")}
            value={findingKind}
            options={UNMATCHED_FINDING_KINDS.map((kind) => ({
              value: kind,
              label: t(`audit.recounts.findingKinds.${kind}`),
            }))}
            onChange={(event) => setFindingKind(event.target.value as UnmatchedFindingKind)}
          />
          <TextField
            label={t("audit.recounts.scannedSkuCodeLabel")}
            value={findingSkuCode}
            onChange={(event) => setFindingSkuCode(event.target.value)}
          />
          <TextField
            label={t("audit.recounts.scannedBatchCodeLabel")}
            value={findingBatchCode}
            onChange={(event) => setFindingBatchCode(event.target.value)}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField
            label={t("audit.common.quantity")}
            type="number"
            min={1}
            step={1}
            value={findingQuantity}
            onChange={(event) => setFindingQuantity(event.target.value)}
          />
          <TextAreaField
            label={t("audit.common.note")}
            value={findingNote}
            maxLength={500}
            onChange={(event) => setFindingNote(event.target.value)}
          />
        </div>
        <Button type="button" variant="secondary" className="min-h-11" onClick={handleAddUnmatched}>
          {t("audit.recounts.addUnmatchedFinding")}
        </Button>

        {unmatchedFindings.length > 0 ? (
          <ul className="space-y-2 text-sm">
            {unmatchedFindings.map((finding, index) => (
              <li
                key={`${finding.findingKind}-${finding.scannedSkuCode}-${finding.scannedBatchCode ?? "none"}-${finding.quantity}-${finding.note ?? "none"}`}
                className="flex items-center justify-between gap-3 rounded border border-[var(--color-border)] px-3 py-2"
              >
                <span className="min-w-0">
                  {t(`audit.recounts.findingKinds.${finding.findingKind}`)} ·{" "}
                  <span className="font-mono font-medium">{finding.scannedSkuCode}</span>
                  {finding.scannedBatchCode ? ` · ${finding.scannedBatchCode}` : ""} ·{" "}
                  {t("audit.common.quantity")}: {finding.quantity}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 shrink-0"
                  onClick={() => {
                    const nextFindings = removeDraftUnmatchedFinding(unmatchedFindings, index);
                    setUnmatchedFindings(nextFindings);
                    persistDraft(confirmedEmptyBin, countedLines, nextFindings);
                  }}
                >
                  {t("audit.common.remove")}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <CheckboxField
          label={t("audit.recounts.emptyBinConfirm")}
          checked={confirmedEmptyBin}
          onCheckedChange={(checked) => {
            setConfirmedEmptyBin(checked);
            persistDraft(checked, countedLines, unmatchedFindings);
          }}
        />
        <Button
          type="button"
          variant="primary"
          className="min-h-11"
          disabled={isPending}
          onClick={handleSubmit}
        >
          {t("audit.recounts.submitCount")}
        </Button>
      </div>
    </div>
  );
}
