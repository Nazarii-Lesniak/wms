"use client";

import { PackagePlus, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { LabelPrintDialog } from "@/shared/labels";
import { Button, ErrorAlert, SelectField, StatusBadge, TextField } from "@/shared/ui";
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

  const [expeditionBinId, setExpeditionBinId] = useState<string>(
    expeditionBins.length === 1 ? (expeditionBins[0]?.id ?? "") : "",
  );
  const [parcelCount, setParcelCount] = useState<number>(1);
  const [printOpen, setPrintOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const labelItems = useMemo(() => {
    if (detail.parcels.length > 0) {
      return detail.parcels.map((parcel) => ({
        kind: "sku" as const,
        code: `${parcel.parcelSequence}/${parcel.totalParcels}`,
        title: `${detail.order.orderNumber} · ${detail.partnerName}`,
        barcode: parcel.parcelBarcode,
        batchCode: null,
        expiryDate: null,
        copies: 1,
      }));
    }
    return Array.from({ length: Math.max(1, parcelCount) }, (_, index) => ({
      kind: "sku" as const,
      code: `${index + 1}/${Math.max(1, parcelCount)}`,
      title: `${detail.order.orderNumber} · ${detail.partnerName}`,
      barcode: `${detail.order.orderNumber}-P${String(index + 1).padStart(2, "0")}`,
      batchCode: null,
      expiryDate: null,
      copies: 1,
    }));
  }, [detail.parcels, detail.order.orderNumber, detail.partnerName, parcelCount]);

  async function handlePackAndStage() {
    if (!expeditionBinId || packingAllocations.length === 0) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const count = Math.max(1, Math.min(50, parcelCount));
      const parcels = Array.from({ length: count }, (_, parcelIndex) => ({
        items: packingAllocations.map((allocation) => {
          const baseShare = Math.floor(allocation.quantity / count);
          const remainder = parcelIndex === 0 ? allocation.quantity % count : 0;
          return {
            outboundOrderLineId: allocation.outboundOrderLineId,
            skuId: allocation.skuId,
            batchId: allocation.batchId,
            quantity: Math.max(1, baseShare + remainder),
          };
        }),
      }));

      const result = await packAndStageOrderAction(warehouseId, detail.order.id, {
        expeditionBinId,
        parcels,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage);
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/outbound/${detail.order.id}/ship`);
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
            max={50}
            value={String(parcelCount)}
            onChange={(event) =>
              setParcelCount(
                Math.max(1, Math.min(50, Number.parseInt(event.target.value, 10) || 1)),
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

      <LabelPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        warehouseId={warehouseId}
        mode="shipping_parcel"
        items={labelItems}
      />
    </div>
  );
}
