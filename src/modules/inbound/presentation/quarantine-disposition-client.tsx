"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorAlert,
  SelectField,
  TextField,
  Toast,
} from "@/shared/ui";
import { QUARANTINE_DISPOSITION_ACTIONS, QUARANTINE_DISPOSITION_REASON_CODES } from "../domain";
import type { QuarantineDispositionDirectoryItem } from "../infrastructure";
import { createQuarantineDispositionAction } from "./actions";

export interface QuarantineStockOption {
  readonly key: string;
  readonly binId: string;
  readonly binAddress: string;
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly batchId: string | null;
  readonly qualityStatus: "defect" | "quarantine";
  readonly quantityAvailable: number;
}

export interface QuarantineDispositionClientProps {
  readonly warehouseId: string;
  readonly dispositions: readonly QuarantineDispositionDirectoryItem[];
  readonly quarantineStock: readonly QuarantineStockOption[];
}

export function QuarantineDispositionClient({
  warehouseId,
  dispositions,
  quarantineStock,
}: QuarantineDispositionClientProps) {
  const t = useTranslations("inbound");
  const router = useRouter();

  const [selectedKey, setSelectedKey] = useState(quarantineStock[0]?.key ?? "");
  const [action, setAction] = useState<string>(QUARANTINE_DISPOSITION_ACTIONS[0]);
  const [quantityInput, setQuantityInput] = useState("1");
  const [reasonCode, setReasonCode] = useState<string>(QUARANTINE_DISPOSITION_REASON_CODES[0]);
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const selectedStock =
    quarantineStock.find((item) => item.key === selectedKey) ?? quarantineStock[0] ?? null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selectedStock) {
      return;
    }
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await createQuarantineDispositionAction({
        warehouseId,
        quarantineBinId: selectedStock.binId,
        skuId: selectedStock.skuId,
        batchId: selectedStock.batchId,
        sourceQualityStatus: selectedStock.qualityStatus,
        action,
        quantity: Number(quantityInput),
        reasonCode,
        reasonExplanation: reasonExplanation.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Disposition failed.");
        return;
      }
      setToastMessage(
        result.data.spawnedTaskId
          ? `Released to good. Putaway task ${result.data.spawnedTaskId.slice(0, 8)} created.`
          : "Quarantine disposition recorded.",
      );
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-[var(--color-ink)]">{t("quarantineTitle")}</h1>
      </div>

      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      {selectedStock ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5"
        >
          <SelectField
            label="Quarantine Stock Lot"
            value={selectedKey}
            onChange={(event) => setSelectedKey(event.target.value)}
            options={quarantineStock.map((item) => ({
              value: item.key,
              label: `${item.binAddress} · ${item.skuCode} (${item.qualityStatus}: ${item.quantityAvailable})`,
            }))}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SelectField
              label="Disposition Action"
              value={action}
              onChange={(event) => setAction(event.target.value)}
              options={QUARANTINE_DISPOSITION_ACTIONS.map((value) => ({ value, label: value }))}
            />
            <TextField
              label="Quantity"
              type="number"
              min={1}
              max={selectedStock.quantityAvailable}
              value={quantityInput}
              onChange={(event) => setQuantityInput(event.target.value)}
            />
            <SelectField
              label="Reason Code"
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value)}
              options={QUARANTINE_DISPOSITION_REASON_CODES.map((value) => ({
                value,
                label: value,
              }))}
            />
          </div>
          {reasonCode === "other" ? (
            <TextField
              label="Explanation"
              value={reasonExplanation}
              onChange={(event) => setReasonExplanation(event.target.value)}
            />
          ) : null}
          <Button type="submit" variant="primary" disabled={pending}>
            Submit Disposition
          </Button>
        </form>
      ) : (
        <EmptyState
          title="No quarantine stock"
          description="No defect or quarantine stock is currently awaiting disposition."
        />
      )}

      <DataTable
        rows={dispositions}
        getRowKey={(row) => row.id}
        columns={[
          { key: "bin", header: "Bin", renderCell: (row) => row.binAddress },
          { key: "sku", header: "SKU", renderCell: (row) => `${row.skuCode} — ${row.skuName}` },
          { key: "action", header: "Action", renderCell: (row) => row.action },
          {
            key: "quantity",
            header: "Quantity",
            align: "right",
            renderCell: (row) => row.quantity,
          },
          { key: "reason", header: "Reason", renderCell: (row) => row.reasonCode },
        ]}
        renderMobileCard={(row) => (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3 text-sm">
            <p className="font-medium">
              {row.binAddress} · {row.skuCode}
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {row.action} · {row.quantity} · {row.reasonCode}
            </p>
          </div>
        )}
      />

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
