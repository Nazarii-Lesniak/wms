"use client";

import { PackagePlus, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { LabelPrintDialog } from "@/shared/labels";
import {
  Button,
  EmptyState,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
} from "@/shared/ui";
import type { OutboundOrderDetailDto } from "../application/types";
import { packAndStageOrderAction } from "./actions";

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
  const [parcelCount, setParcelCount] = useState<number>(1);
  const [printOpen, setPrintOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
    setPending(true);
    setErrorMessage(null);
    try {
      const count = Math.max(1, Math.min(50, Math.min(parcelCount, totalVerifiedUnits)));
      // Distribute verified units flatly across 1..N parcels so every parcel has >= 1 unit and totals match 100%.
      const parcelBuckets: Array<
        Map<
          string,
          {
            readonly outboundOrderLineId: string;
            readonly skuId: string;
            readonly batchId: string | null;
            quantity: number;
          }
        >
      > = Array.from({ length: count }, () => new Map());

      let cursor = 0;
      for (const allocation of packingAllocations) {
        const key = `${allocation.outboundOrderLineId}:${allocation.skuId}:${allocation.batchId ?? "null"}`;
        for (let unit = 0; unit < allocation.quantity; unit += 1) {
          const bucket = parcelBuckets[cursor % count];
          cursor += 1;
          if (!bucket) continue;
          const existing = bucket.get(key);
          if (existing) {
            existing.quantity += 1;
          } else {
            bucket.set(key, {
              outboundOrderLineId: allocation.outboundOrderLineId,
              skuId: allocation.skuId,
              batchId: allocation.batchId,
              quantity: 1,
            });
          }
        }
      }

      const parcels = parcelBuckets
        .map((bucket) => ({ items: Array.from(bucket.values()) }))
        .filter((parcel) => parcel.items.length > 0);

      const result = await packAndStageOrderAction(warehouseId, detail.order.id, {
        expeditionBinId,
        parcels,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage);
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
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              label={t("packing.expeditionBinLabel")}
              value={expeditionBinId}
              onChange={(event) => setExpeditionBinId(event.target.value)}
              options={expeditionBins.map((bin) => ({ value: bin.id, label: bin.code }))}
              className="min-h-11"
            />

            <TextField
              label={t("packing.addParcel")}
              type="number"
              min={1}
              max={Math.min(50, Math.max(1, totalVerifiedUnits))}
              value={String(parcelCount)}
              onChange={(event) =>
                setParcelCount(
                  Math.max(
                    1,
                    Math.min(
                      50,
                      Math.min(
                        Math.max(1, totalVerifiedUnits),
                        Number.parseInt(event.target.value, 10) || 1,
                      ),
                    ),
                  ),
                )
              }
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
