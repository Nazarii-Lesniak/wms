"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  Button,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "@/shared/ui";
import { CHECKER_DISCREPANCY_REASON_CODES } from "../domain";
import type { OutboundOrderDetailDto } from "../application/types";
import { reportCheckerDiscrepancyAction, verifyPickedOrderAction } from "./actions";

export interface CheckerTerminalProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly initialDetail: OutboundOrderDetailDto;
}

export function CheckerTerminal({ warehouseId, locale, initialDetail }: CheckerTerminalProps) {
  const t = useTranslations("outbound");
  const router = useRouter();
  const detail = initialDetail;

  const packingAllocations = useMemo(
    () => detail.allocations.filter((allocation) => allocation.stage === "staged_packing"),
    [detail.allocations],
  );

  const [verifiedQuantities, setVerifiedQuantities] = useState<Readonly<Record<string, string>>>(
    () =>
      Object.fromEntries(
        packingAllocations.map((allocation) => [allocation.id, String(allocation.quantity)]),
      ),
  );
  const [discrepancyKind, setDiscrepancyKind] = useState<"shortage" | "damaged">("shortage");
  const [discrepancyReasonCode, setDiscrepancyReasonCode] = useState<string>(
    CHECKER_DISCREPANCY_REASON_CODES[0] ?? "count_mismatch",
  );
  const [discrepancyNotes, setDiscrepancyNotes] = useState("");
  const [discrepancyQty, setDiscrepancyQty] = useState("1");
  const [selectedAllocationId, setSelectedAllocationId] = useState<string>(
    packingAllocations[0]?.id ?? "",
  );
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleVerifyOrder() {
    setPending(true);
    setErrorMessage(null);
    try {
      const verifiedItems = packingAllocations.map((allocation) => {
        const parsed = Number.parseInt(
          verifiedQuantities[allocation.id] ?? String(allocation.quantity),
          10,
        );
        return {
          outboundOrderLineId: allocation.outboundOrderLineId,
          skuId: allocation.skuId,
          batchId: allocation.batchId,
          quantity: Number.isNaN(parsed) ? allocation.quantity : parsed,
        };
      });

      const result = await verifyPickedOrderAction(warehouseId, detail.order.id, {
        verifiedItems,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage);
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/outbound/${detail.order.id}/pack`);
    } finally {
      setPending(false);
    }
  }

  async function handleFlagDiscrepancy() {
    const target =
      packingAllocations.find((item) => item.id === selectedAllocationId) ?? packingAllocations[0];
    if (!target) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const parsedQty = Number.parseInt(discrepancyQty, 10);
      const result = await reportCheckerDiscrepancyAction(warehouseId, detail.order.id, {
        outboundOrderLineId: target.outboundOrderLineId,
        skuId: target.skuId,
        batchId: target.batchId,
        discrepancyKind,
        quantity: Number.isNaN(parsedQty) || parsedQty <= 0 ? 1 : parsedQty,
        reasonCode: discrepancyReasonCode,
        reasonExplanation: discrepancyNotes.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage);
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/outbound`);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("checking.title")} — {detail.order.orderNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("checking.subtitle")}</p>
        </div>
        <StatusBadge variant="info">{t(`statuses.${detail.order.status}`)}</StatusBadge>
      </div>

      {errorMessage ? <ErrorAlert message={errorMessage} /> : null}

      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        {packingAllocations.map((allocation) => (
          <div
            key={allocation.id}
            className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-3 sm:grid-cols-[1fr_10rem] sm:items-end"
          >
            <div>
              <div className="font-mono text-sm font-semibold text-[var(--color-ink)]">
                {allocation.skuCode}
              </div>
              <div className="text-xs text-[var(--color-ink-muted)]">
                {allocation.canonicalAddress ?? allocation.locationId}
                {allocation.batchNumber ? ` · ${allocation.batchNumber}` : ""}
              </div>
            </div>
            <TextField
              label={t("checking.verifiedQtyLabel")}
              type="number"
              min={1}
              value={verifiedQuantities[allocation.id] ?? String(allocation.quantity)}
              onChange={(event) =>
                setVerifiedQuantities((prev) => ({
                  ...prev,
                  [allocation.id]: event.target.value,
                }))
              }
              className="min-h-11"
            />
          </div>
        ))}

        <Button
          type="button"
          className="min-h-11"
          data-testid="checker-verify-button"
          disabled={pending || packingAllocations.length === 0}
          onClick={() => void handleVerifyOrder()}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{t("checking.verifyOrder")}</span>
        </Button>
      </div>

      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SelectField
            label={t("columns.orderNumber")}
            value={selectedAllocationId}
            onChange={(event) => setSelectedAllocationId(event.target.value)}
            options={packingAllocations.map((allocation) => ({
              value: allocation.id,
              label: `${allocation.skuCode} (${allocation.quantity})`,
            }))}
            className="min-h-11"
          />
          <SelectField
            label={t("checking.discrepancyReasonLabel")}
            value={discrepancyReasonCode}
            onChange={(event) => setDiscrepancyReasonCode(event.target.value)}
            options={CHECKER_DISCREPANCY_REASON_CODES.map((code) => ({
              value: code,
              label: code,
            }))}
            className="min-h-11"
          />
          <SelectField
            label={t("columns.status")}
            value={discrepancyKind}
            onChange={(event) => setDiscrepancyKind(event.target.value as "shortage" | "damaged")}
            options={[
              { value: "shortage", label: "shortage" },
              { value: "damaged", label: "damaged" },
            ]}
            className="min-h-11"
          />
        </div>
        <TextField
          label={t("checking.verifiedQtyLabel")}
          type="number"
          min={1}
          value={discrepancyQty}
          onChange={(event) => setDiscrepancyQty(event.target.value)}
          className="min-h-11"
        />
        <TextAreaField
          label={t("checking.discrepancyNotesLabel")}
          value={discrepancyNotes}
          onChange={(event) => setDiscrepancyNotes(event.target.value)}
          rows={2}
        />
        <Button
          type="button"
          variant="danger"
          className="min-h-11"
          data-testid="checker-flag-discrepancy-button"
          disabled={pending || packingAllocations.length === 0}
          onClick={() => void handleFlagDiscrepancy()}
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <span>{t("checking.flagDiscrepancy")}</span>
        </Button>
      </div>
    </div>
  );
}
