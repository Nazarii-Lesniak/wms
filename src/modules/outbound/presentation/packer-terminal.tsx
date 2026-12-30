"use client";

import { PackagePlus, Plus, Printer, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { LabelPrintDialog } from "@/shared/labels";
import {
  BarcodeScanInput,
  Button,
  EmptyState,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
} from "@/shared/ui";
import type { OutboundOrderDetailDto } from "../application/types";
import { packAndStageOrderAction } from "./actions";
import { mapOutboundActionError } from "./outbound-error-mapper";

export interface ExpeditionBinOption {
  readonly id: string;
  readonly code: string;
}

export interface PackerTerminalProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly initialDetail: OutboundOrderDetailDto;
  readonly expeditionBins: readonly ExpeditionBinOption[];
}

export function PackerTerminal({
  warehouseId,
  locale,
  initialDetail,
  expeditionBins,
}: PackerTerminalProps) {
  const t = useTranslations("outbound");
  const router = useRouter();
  const detail = initialDetail;

  const packingAllocations = useMemo(
    () => detail.allocations.filter((allocation) => allocation.stage === "staged_packing"),
    [detail.allocations],
  );
  const totalVerifiedUnits = useMemo(
    () => packingAllocations.reduce((sum, item) => sum + item.quantity, 0),
    [packingAllocations],
  );

  const [expeditionBinId, setExpeditionBinId] = useState<string>(
    expeditionBins.length === 1 ? (expeditionBins[0]?.id ?? "") : "",
  );
  const [parcelDrafts, setParcelDrafts] = useState<
    readonly { readonly id: string; readonly quantities: Readonly<Record<string, number>> }[]
  >(() => [
    {
      id: "parcel-1",
      quantities: Object.fromEntries(
        packingAllocations.map((allocation) => [allocation.id, allocation.quantity]),
      ),
    },
  ]);
  const [printOpen, setPrintOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parcelCount = parcelDrafts.length;

  const remainingByAllocationId = useMemo(() => {
    const map = new Map<string, number>();
    for (const allocation of packingAllocations) {
      const assigned = parcelDrafts.reduce(
        (sum, parcel) => sum + (parcel.quantities[allocation.id] ?? 0),
        0,
      );
      map.set(allocation.id, allocation.quantity - assigned);
    }
    return map;
  }, [packingAllocations, parcelDrafts]);

  const totalRemainingUnits = useMemo(
    () => Array.from(remainingByAllocationId.values()).reduce((sum, value) => sum + value, 0),
    [remainingByAllocationId],
  );

  function handleAddParcel() {
    if (parcelDrafts.length >= 50 || parcelDrafts.length >= Math.max(1, totalVerifiedUnits)) {
      return;
    }
    setParcelDrafts((prev) => [
      ...prev,
      {
        id: `parcel-${Date.now()}-${prev.length + 1}`,
        quantities: Object.fromEntries(
          packingAllocations.map((allocation) => [
            allocation.id,
            Math.max(0, remainingByAllocationId.get(allocation.id) ?? 0),
          ]),
        ),
      },
    ]);
  }

  function handleRemoveParcel(parcelId: string) {
    setParcelDrafts((prev) =>
      prev.length > 1 ? prev.filter((parcel) => parcel.id !== parcelId) : prev,
    );
  }

  function handleParcelQuantityChange(parcelId: string, allocationId: string, rawValue: string) {
    const parsed = Math.max(0, Number.parseInt(rawValue, 10) || 0);
    setParcelDrafts((prev) =>
      prev.map((parcel) =>
        parcel.id === parcelId
          ? { ...parcel, quantities: { ...parcel.quantities, [allocationId]: parsed } }
          : parcel,
      ),
    );
  }

  const selectedExpeditionBinCode =
    expeditionBins.find((bin) => bin.id === expeditionBinId)?.code ?? "";

  const labelItems = useMemo(() => {
    if (detail.parcels.length > 0) {
      return detail.parcels.map((parcel) => ({
        id: parcel.id,
        kind: "shipping_parcel" as const,
        code: parcel.parcelBarcode,
        title: `${detail.order.orderNumber} (${parcel.parcelSequence}/${parcel.totalParcels})`,
        barcode: parcel.parcelBarcode,
        batchCode: null,
        expiryDate: null,
        copies: 1,
        orderNumber: detail.order.orderNumber,
        parcelSequence: parcel.parcelSequence,
        totalParcels: parcel.totalParcels,
        partnerName: detail.partnerName,
        expeditionBinCode: parcel.expeditionBinCode,
      }));
    }
    const effectiveCount = Math.max(1, Math.min(50, parcelCount));
    return Array.from({ length: effectiveCount }, (_, index) => {
      const sequence = index + 1;
      const parcelBarcode = `${detail.order.orderNumber}-P${sequence}`;
      return {
        id: `preview-${sequence}`,
        kind: "shipping_parcel" as const,
        code: parcelBarcode,
        title: `${detail.order.orderNumber} (${sequence}/${effectiveCount})`,
        barcode: parcelBarcode,
        batchCode: null,
        expiryDate: null,
        copies: 1,
        orderNumber: detail.order.orderNumber,
        parcelSequence: sequence,
        totalParcels: effectiveCount,
        partnerName: detail.partnerName,
        expeditionBinCode: selectedExpeditionBinCode,
      };
    });
  }, [
    detail.parcels,
    detail.order.orderNumber,
    detail.partnerName,
    parcelCount,
    selectedExpeditionBinCode,
  ]);

  async function handlePackAndStage() {
    if (!expeditionBinId || packingAllocations.length === 0) return;
    const hasUnmatched = Array.from(remainingByAllocationId.values()).some((value) => value !== 0);
    if (hasUnmatched) {
      setErrorMessage(t("packing.unassignedUnitsError"));
      return;
    }

    const parcels = parcelDrafts
      .map((parcel) => ({
        items: packingAllocations
          .map((allocation) => ({
            outboundOrderLineId: allocation.outboundOrderLineId,
            skuId: allocation.skuId,
            batchId: allocation.batchId,
            quantity: parcel.quantities[allocation.id] ?? 0,
          }))
          .filter((item) => item.quantity > 0),
      }))
      .filter((parcel) => parcel.items.length > 0)
      .map((parcel, index) => ({
        parcelSequence: index + 1,
        items: parcel.items,
      }));

    if (parcels.length === 0) {
      setErrorMessage(t("packing.unassignedUnitsError"));
      return;
    }

    setPending(true);
    setErrorMessage(null);
    try {
      const result = await packAndStageOrderAction(warehouseId, detail.order.id, {
        expeditionBinId,
        parcels,
      });
      if (!result.ok) {
        setErrorMessage(mapOutboundActionError(t as never, result));
        return;
      }
      if (result.data.order.holdKind) {
        setErrorMessage(t("errors.holdEscalated"));
        router.refresh();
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
            {t("packing.title")} — {detail.order.orderNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("packing.subtitle")}</p>
        </div>
        <StatusBadge variant="warning">{t(`statuses.${detail.order.status}`)}</StatusBadge>
      </div>

      {errorMessage ? <ErrorAlert message={errorMessage} /> : null}

      {packingAllocations.length === 0 ? (
        <EmptyState
          title={t("packing.emptyParcelsTitle")}
          description={t("packing.emptyParcelsDescription")}
        />
      ) : (
        <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--color-ink)]">
                {t("packing.remainingUnitsLabel")}:{" "}
                <span className="font-mono tabular-nums">{totalRemainingUnits}</span> /{" "}
                <span className="font-mono tabular-nums">{totalVerifiedUnits}</span>
              </span>
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                disabled={parcelDrafts.length >= 50 || parcelDrafts.length >= totalVerifiedUnits}
                onClick={handleAddParcel}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t("packing.addParcel")}</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {packingAllocations.map((allocation) => {
                const remaining = remainingByAllocationId.get(allocation.id) ?? 0;
                return (
                  <div
                    key={allocation.id}
                    className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs"
                  >
                    <span className="font-mono font-medium">
                      {allocation.skuCode}
                      {allocation.batchNumber ? ` · ${allocation.batchNumber}` : ""}
                    </span>
                    <span className="font-mono tabular-nums">
                      {remaining} / {allocation.quantity}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            {parcelDrafts.map((parcel, index) => {
              const sequence = index + 1;
              return (
                <div
                  key={parcel.id}
                  className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-[var(--color-ink)]">
                      {detail.order.orderNumber}-P{sequence} ({sequence}/{parcelDrafts.length})
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      className="min-h-11"
                      disabled={parcelDrafts.length <= 1}
                      onClick={() => handleRemoveParcel(parcel.id)}
                      aria-label={t("packing.removeParcel")}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {packingAllocations.map((allocation) => (
                      <TextField
                        key={`${parcel.id}-${allocation.id}`}
                        label={`${allocation.skuCode}${allocation.batchNumber ? ` · ${allocation.batchNumber}` : ""} (${t("packing.assignedUnitsLabel")})`}
                        type="number"
                        min={0}
                        max={allocation.quantity}
                        value={String(parcel.quantities[allocation.id] ?? 0)}
                        onChange={(event) =>
                          handleParcelQuantityChange(parcel.id, allocation.id, event.target.value)
                        }
                        className="min-h-11"
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <BarcodeScanInput
              label={t("packing.scanExpeditionBinLabel")}
              placeholder={expeditionBins[0]?.code ?? "EXP-01"}
              scanLabel={t("packing.packAndStage")}
              cameraLabel="QR"
              simulateLabel={t("packing.simulateScan")}
              matchedLabel={(code) => code}
              notFoundLabel={t("packing.expeditionBinLabel")}
              options={expeditionBins.map((bin) => ({ id: bin.id, label: bin.code }))}
              value={expeditionBinId}
              onSelectId={setExpeditionBinId}
            />

            <SelectField
              label={t("packing.expeditionBinLabel")}
              value={expeditionBinId}
              onChange={(event) => setExpeditionBinId(event.target.value)}
              options={expeditionBins.map((bin) => ({ value: bin.id, label: bin.code }))}
              className="min-h-11"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => setPrintOpen(true)}
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>{t("packing.printLabels")}</span>
            </Button>

            <Button
              type="button"
              className="min-h-11"
              data-testid="pack-and-stage-button"
              disabled={pending || !expeditionBinId || packingAllocations.length === 0}
              onClick={() => void handlePackAndStage()}
            >
              <PackagePlus className="h-4 w-4" aria-hidden="true" />
              <span>{t("packing.packAndStage")}</span>
            </Button>
          </div>
        </div>
      )}

      <LabelPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        mode="shipping_parcel"
        items={labelItems}
        title={t("packing.printLabels")}
      />
    </div>
  );
}
