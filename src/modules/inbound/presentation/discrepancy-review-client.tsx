"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  DataTable,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import { CLOSURE_REASON_CODES } from "../domain";
import type { AsnDetailView } from "../infrastructure";
import { closeDiscrepancyAsnAction, reopenDiscrepancyAsnAction } from "./actions";

export interface DiscrepancyReviewClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly asn: AsnDetailView;
}

export function DiscrepancyReviewClient({
  warehouseId,
  locale,
  asn,
}: DiscrepancyReviewClientProps) {
  const t = useTranslations("inbound");
  const router = useRouter();

  const [closureReasonCode, setClosureReasonCode] = useState<string>(CLOSURE_REASON_CODES[0]);
  const [closureReasonExplanation, setClosureReasonExplanation] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  async function handleReopen(): Promise<void> {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await reopenDiscrepancyAsnAction(warehouseId, asn.id);
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Failed to reopen ASN.");
        return;
      }
      setToastMessage("ASN reopened for receiving.");
      router.push(`/${locale}/w/${warehouseId}/inbound/${asn.id}/receive`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleClose(): Promise<void> {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await closeDiscrepancyAsnAction({
        warehouseId,
        asnId: asn.id,
        closureReasonCode,
        closureReasonExplanation: closureReasonExplanation.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Failed to close discrepancy.");
        return;
      }
      setToastMessage("Discrepancy ASN closed.");
      router.push(`/${locale}/w/${warehouseId}/inbound`);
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
            {t("discrepancyTitle")} — {asn.asnNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{asn.partnerName}</p>
        </div>
        <StatusBadge variant="warning">{asn.status}</StatusBadge>
      </div>

      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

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
          {
            key: "rcv",
            header: "Total Received",
            align: "right",
            renderCell: (row) => row.goodQuantity + row.defectQuantity + row.quarantineQuantity,
          },
        ]}
        renderMobileCard={(row) => (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3 text-sm">
            <p className="font-medium">
              {row.skuCode} — {row.skuName}
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Expected {row.expectedQuantity} · Received{" "}
              {row.goodQuantity + row.defectQuantity + row.quarantineQuantity}
            </p>
          </div>
        )}
      />

      <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField
            label="Closure Reason Code"
            value={closureReasonCode}
            onChange={(event) => setClosureReasonCode(event.target.value)}
            options={CLOSURE_REASON_CODES.map((code) => ({ value: code, label: code }))}
          />
          {closureReasonCode === "other" ? (
            <TextField
              label="Closure Explanation"
              value={closureReasonExplanation}
              onChange={(event) => setClosureReasonExplanation(event.target.value)}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={pending} onClick={handleReopen}>
            Reopen Receiving
          </Button>
          <Button type="button" variant="primary" disabled={pending} onClick={handleClose}>
            Approve & Close Discrepancy
          </Button>
        </div>
      </div>

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
