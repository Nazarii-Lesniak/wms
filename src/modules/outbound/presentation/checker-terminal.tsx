"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  BarcodeScanInput,
  Button,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "@/shared/ui";
import type { OutboundOrderDetailDto } from "../application/types";
import { CHECKER_DISCREPANCY_REASON_CODES } from "../domain";
import { reportCheckerDiscrepancyAction, verifyPickedOrderAction } from "./actions";
import { mapOutboundActionError } from "./outbound-error-mapper";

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

  const [verifiedQuantities, setVerifiedQuantities] = useState<Readonly<Record<string, number>>>(
    () => Object.fromEntries(packingAllocations.map((allocation) => [allocation.id, 0])),
  );
  const [scanValue, setScanValue] = useState("");
  const [discrepancyKind, setDiscrepancyKind] = useState<"shortage" | "damaged">("shortage");
  const [discrepancyReasonCode, setDiscrepancyReasonCode] = useState<string>(
    CHECKER_DISCREPANCY_REASON_CODES[0] ?? "missing_units",
  );
  const [discrepancyNotes, setDiscrepancyNotes] = useState("");
  const [discrepancyQuantity, setDiscrepancyQuantity] = useState("1");
  const [selectedAllocationId, setSelectedAllocationId] = useState<string>(
    packingAllocations[0]?.id ?? "",
  );
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const allVerified =
    packingAllocations.length > 0 &&
    packingAllocations.every(
      (allocation) => (verifiedQuantities[allocation.id] ?? 0) === allocation.quantity,
    );

  function handleScanAllocation(allocationId: string) {
    const match = packingAllocations.find((item) => item.id === allocationId);
    if (!match) return;
    setVerifiedQuantities((prev) => ({
      ...prev,
      [match.id]: Math.min(match.quantity, (prev[match.id] ?? 0) + 1),
    }));
    setScanValue("");
  }

  async function handleVerifyOrder() {
    if (!allVerified) {
      setErrorMessage(t("checking.incompleteVerification"));
      return;
    }
    setPending(true);
    setErrorMessage(null);
    try {
      const verifiedItems = packingAllocations.map((allocation) => ({
        outboundOrderLineId: allocation.outboundOrderLineId,
        skuId: allocation.skuId,
        batchId: allocation.batchId,
        quantity: verifiedQuantities[allocation.id] ?? 0,
      }));

      const result = await verifyPickedOrderAction(warehouseId, detail.order.id, {
        verifiedItems,
      });
      if (!result.ok) {
        setErrorMessage(mapOutboundActionError(t as never, result));
        return;
      }
      if (result.data.holdKind) {
        setErrorMessage(t("errors.holdEscalated"));
        router.refresh();
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/outbound`);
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
      const parsedQuantity = Number.parseInt(discrepancyQuantity, 10);
      const result = await reportCheckerDiscrepancyAction(warehouseId, detail.order.id, {
        outboundOrderLineId: target.outboundOrderLineId,
        skuId: target.skuId,
        batchId: target.batchId,
        discrepancyKind,
        quantity: Number.isNaN(parsedQuantity) || parsedQuantity <= 0 ? 1 : parsedQuantity,
        reasonCode: discrepancyReasonCode,
        reasonExplanation: discrepancyNotes.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(mapOutboundActionError(t as never, result));
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/outbound`);
    } finally {
      setPending(false);
    }
  }

  const unverifiedAllocations = packingAllocations.filter(
    (allocation) => (verifiedQuantities[allocation.id] ?? 0) < allocation.quantity,
  );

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

      <ErrorAlert variant="info" message={t("checking.localBufferNote")} />
      {errorMessage ? <ErrorAlert message={errorMessage} /> : null}

      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <BarcodeScanInput
          label={t("checking.scanItemLabel")}
          placeholder="SKU-..."
          scanLabel={t("checking.verifyOrder")}
          cameraLabel="QR"
          simulateLabel={t("checking.scanItemLabel")}
          matchedLabel={(label) => label}
          notFoundLabel={t("form.skuLabel")}
          options={(unverifiedAllocations.length > 0
            ? unverifiedAllocations
            : packingAllocations
          ).map((allocation) => ({
            id: allocation.id,
            label: `${allocation.skuCode}${allocation.batchNumber ? ` · ${allocation.batchNumber}` : ""}`,
          }))}
          value={scanValue}
          onSelectId={handleScanAllocation}
        />

        {packingAllocations.map((allocation) => (
          <div
            key={allocation.id}
            className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-3 sm:grid-cols-[1fr_10rem] sm:items-end"
          >
            <div>
              <div className="font-mono text-sm font-semibold text-[var(--color-ink)]">
                {allocation.skuCode} ({verifiedQuantities[allocation.id] ?? 0} /{" "}
                {allocation.quantity})
              </div>
              <div className="text-xs text-[var(--color-ink-muted)]">
                {allocation.canonicalAddress ?? allocation.locationId}
                {allocation.batchNumber ? ` · ${allocation.batchNumber}` : ""}
              </div>
            </div>
            <TextField
              label={t("checking.verifiedQtyLabel")}
              type="number"
              min={0}
              max={allocation.quantity}
              value={String(verifiedQuantities[allocation.id] ?? 0)}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                setVerifiedQuantities((prev) => ({
                  ...prev,
                  [allocation.id]: Number.isNaN(parsed)
                    ? 0
                    : Math.max(0, Math.min(allocation.quantity, parsed)),
                }));
              }}
              className="min-h-11"
            />
          </div>
        ))}

        <Button
          type="button"
          className="min-h-11"
          data-testid="checker-verify-button"
          disabled={pending || !allVerified}
          onClick={() => void handleVerifyOrder()}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{t("checking.verifyOrder")}</span>
        </Button>
      </div>

      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SelectField
            label={t("checking.discrepancyLineLabel")}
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
              label: t(`reasonCodes.${code}`),
            }))}
            className="min-h-11"
          />
          <SelectField
            label={t("checking.discrepancyKindLabel")}
            value={discrepancyKind}
            onChange={(event) => setDiscrepancyKind(event.target.value as "shortage" | "damaged")}
            options={[
              { value: "shortage", label: t("checking.discrepancyKindShortage") },
              { value: "damaged", label: t("checking.discrepancyKindDamaged") },
            ]}
            className="min-h-11"
          />
        </div>
        <TextField
          label={t("checking.discrepancyQuantityLabel")}
          type="number"
          min={1}
          value={discrepancyQuantity}
          onChange={(event) => setDiscrepancyQuantity(event.target.value)}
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
