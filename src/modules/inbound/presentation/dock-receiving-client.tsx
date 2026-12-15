"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { generateUuidV7 } from "@/shared/ids";
import { type LabelItemInput, LabelPrintDialog } from "@/shared/labels";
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
import type { AsnDetailView } from "../infrastructure";
import { confirmReceiptBatchAction, finishReceivingAsnAction } from "./actions";

export interface DockBinOption {
  readonly id: string;
  readonly label: string;
}

export interface DockReceivingClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly asn: AsnDetailView;
  readonly receivingBins: readonly DockBinOption[];
  readonly quarantineBins: readonly DockBinOption[];
}

export function DockReceivingClient({
  warehouseId,
  locale,
  asn,
  receivingBins,
  quarantineBins,
}: DockReceivingClientProps) {
  const t = useTranslations("inbound");
  const router = useRouter();

  const [selectedLineId, setSelectedLineId] = useState(asn.lines[0]?.id ?? "");
  const [qualityStatus, setQualityStatus] = useState<ReceivingQualityStatus>("good");
  const [targetBinId, setTargetBinId] = useState(receivingBins[0]?.id ?? "");
  const [quantityInput, setQuantityInput] = useState("1");
  const [batchCode, setBatchCode] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [reasonCode, setReasonCode] = useState<string>(RECEIPT_EXCEPTION_REASON_CODES[0]);
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [discrepancyReasonCode, setDiscrepancyReasonCode] = useState<string>(
    DISCREPANCY_REASON_CODES[0],
  );
  const [discrepancyExplanation, setDiscrepancyExplanation] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateUuidV7());
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);

  const selectedLine = asn.lines.find((line) => line.id === selectedLineId) ?? asn.lines[0] ?? null;
  const activeBins = qualityStatus === "good" ? receivingBins : quarantineBins;

  const labelItems: LabelItemInput[] = selectedLine
    ? [
        {
          kind: "sku",
          code: selectedLine.skuCode,
          title: selectedLine.skuName,
          barcode: selectedLine.barcode,
          batchCode: batchCode.trim() || null,
          expiryDate: expiryDate.trim() || null,
          copies: 1,
        },
      ]
    : [];

  async function handleConfirmReceipt(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selectedLine) {
      return;
    }
    setErrorMessage(null);
    setWarningMessage(null);
    setPending(true);
    try {
      const result = await confirmReceiptBatchAction({
        warehouseId,
        asnId: asn.id,
        asnLineId: selectedLine.id,
        idempotencyKey,
        batchCode: batchCode.trim() || null,
        expiryDate: expiryDate.trim() || null,
        qualityStatus,
        targetBinId,
        quantity: Number(quantityInput),
        reasonCode: qualityStatus === "good" ? null : reasonCode,
        reasonExplanation: qualityStatus === "good" ? null : reasonExplanation.trim() || null,
      });

      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Receipt failed.");
        return;
      }

      if (result.data.receiptBatch.autoQuarantinedReason) {
        setWarningMessage(
          `Batch auto-quarantined (${result.data.receiptBatch.autoQuarantinedReason}).`,
        );
      }
      setIdempotencyKey(generateUuidV7());
      setToastMessage(
        result.data.spawnedTaskId
          ? `Receipt confirmed. Putaway task ${result.data.spawnedTaskId.slice(0, 8)} queued.`
          : "Receipt batch confirmed.",
      );
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleFinishReceiving(): Promise<void> {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await finishReceivingAsnAction({
        warehouseId,
        asnId: asn.id,
        discrepancyReasonCode,
        discrepancyReasonExplanation: discrepancyExplanation.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Failed to finish receiving.");
        return;
      }
      setToastMessage(`ASN transitioned to ${result.data.status}.`);
      router.push(`/${locale}/w/${warehouseId}/inbound`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("dockTitle")} — {asn.asnNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{asn.partnerName}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge variant="info">{asn.status}</StatusBadge>
          <Button type="button" variant="secondary" onClick={() => setLabelsOpen(true)}>
            {t("printLabels")}
          </Button>
        </div>
      </div>

      {warningMessage ? <ErrorAlert variant="warning" message={warningMessage} /> : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <form
        onSubmit={handleConfirmReceipt}
        className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <BarcodeScanInput
            label="Scan SKU"
            placeholder="Scan or enter SKU barcode..."
            scanLabel="Scan"
            cameraLabel="Camera"
            simulateLabel="Simulate Scan"
            matchedLabel={(addr) => `Matched: ${addr}`}
            notFoundLabel="SKU not on this ASN"
            options={asn.lines.map((line) => ({
              id: line.id,
              label: `${line.skuCode} — ${line.skuName}`,
            }))}
            value={selectedLineId}
            onSelectId={setSelectedLineId}
          />

          <BarcodeScanInput
            label="Scan Target Bin"
            placeholder="Scan Receiving or Quarantine Bin..."
            scanLabel="Scan"
            cameraLabel="Camera"
            simulateLabel="Simulate Scan"
            matchedLabel={(addr) => `Bin: ${addr}`}
            notFoundLabel="Bin not found"
            options={activeBins}
            value={targetBinId}
            onSelectId={setTargetBinId}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SelectField
            label="Quality Status"
            value={qualityStatus}
            onChange={(event) => {
              const next = event.target.value as ReceivingQualityStatus;
              setQualityStatus(next);
              const bins = next === "good" ? receivingBins : quarantineBins;
              setTargetBinId(bins[0]?.id ?? "");
            }}
            options={[
              { value: "good", label: "good (Receiving)" },
              { value: "defect", label: "defect (Quarantine)" },
              { value: "quarantine", label: "quarantine (Quarantine)" },
            ]}
          />
          <TextField
            label="Quantity (Base UoM)"
            type="number"
            min={1}
            value={quantityInput}
            onChange={(event) => setQuantityInput(event.target.value)}
          />
          <TextField
            label="Batch Code"
            value={batchCode}
            onChange={(event) => setBatchCode(event.target.value)}
            disabled={selectedLine ? !selectedLine.isBatchTracked : false}
          />
        </div>

        {selectedLine?.isExpiryTracked ? (
          <TextField
            label="Expiry Date"
            type="date"
            value={expiryDate}
            onChange={(event) => setExpiryDate(event.target.value)}
          />
        ) : null}

        {qualityStatus !== "good" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField
              label="Exception Reason Code"
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value)}
              options={RECEIPT_EXCEPTION_REASON_CODES.map((code) => ({ value: code, label: code }))}
            />
            {reasonCode === "other" ? (
              <TextField
                label="Explanation"
                value={reasonExplanation}
                onChange={(event) => setReasonExplanation(event.target.value)}
              />
            ) : null}
          </div>
        ) : null}

        <Button type="submit" variant="primary" disabled={pending || !selectedLine || !targetBinId}>
          Confirm Receipt Batch
        </Button>
      </form>

      <DataTable
        rows={asn.lines}
        getRowKey={(row) => row.id}
        columns={[
          { key: "sku", header: "SKU", renderCell: (row) => `${row.skuCode} — ${row.skuName}` },
          {
            key: "exp",
            header: "Expected",
            align: "right",
            renderCell: (row) => row.expectedQuantity,
          },
          { key: "good", header: "Good", align: "right", renderCell: (row) => row.goodQuantity },
          {
            key: "exc",
            header: "Defect / Quarantine",
            align: "right",
            renderCell: (row) => row.defectQuantity + row.quarantineQuantity,
          },
        ]}
        renderMobileCard={(row) => (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3 text-sm">
            <p className="font-medium">
              {row.skuCode} — {row.skuName}
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Expected {row.expectedQuantity} · Good {row.goodQuantity} · Exc{" "}
              {row.defectQuantity + row.quarantineQuantity}
            </p>
          </div>
        )}
      />

      <div className="flex flex-wrap items-end justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField
            label="Discrepancy Reason (if variance/defect)"
            value={discrepancyReasonCode}
            onChange={(event) => setDiscrepancyReasonCode(event.target.value)}
            options={DISCREPANCY_REASON_CODES.map((code) => ({ value: code, label: code }))}
          />
          {discrepancyReasonCode === "other" ? (
            <TextField
              label="Discrepancy Explanation"
              value={discrepancyExplanation}
              onChange={(event) => setDiscrepancyExplanation(event.target.value)}
            />
          ) : null}
        </div>
        <Button type="button" variant="primary" disabled={pending} onClick={handleFinishReceiving}>
          Finish Receiving
        </Button>
      </div>

      <LabelPrintDialog open={labelsOpen} onOpenChange={setLabelsOpen} items={labelItems} />
      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
