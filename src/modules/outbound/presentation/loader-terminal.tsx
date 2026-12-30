"use client";

import { CheckCircle2, Printer, Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { LabelPrintDialog } from "@/shared/labels";
import { BarcodeScanInput, Button, ErrorAlert, StatusBadge } from "@/shared/ui";
import type { OutboundOrderDetailDto } from "../application/types";
import { confirmOrderShipmentAction } from "./actions";
import { mapOutboundActionError } from "./outbound-error-mapper";

export interface LoaderTerminalProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly initialDetail: OutboundOrderDetailDto;
}

export function LoaderTerminal({ warehouseId, locale, initialDetail }: LoaderTerminalProps) {
  const t = useTranslations("outbound");
  const router = useRouter();
  const detail = initialDetail;

  const activeParcels = useMemo(
    () => detail.parcels.filter((parcel) => parcel.status === "active"),
    [detail.parcels],
  );
  const [scannedBarcodes, setScannedBarcodes] = useState<readonly string[]>([]);
  const [scanValue, setScanValue] = useState("");
  const [printOpen, setPrintOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const unscannedParcels = useMemo(
    () => activeParcels.filter((parcel) => !scannedBarcodes.includes(parcel.parcelBarcode)),
    [activeParcels, scannedBarcodes],
  );

  const allParcelsScanned = activeParcels.length > 0 && unscannedParcels.length === 0;

  function handleScanParcel(barcode: string) {
    if (!barcode || scannedBarcodes.includes(barcode)) return;
    setScannedBarcodes((prev) => [...prev, barcode]);
    setScanValue("");
  }

  async function handleConfirmShipment() {
    if (!allParcelsScanned) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await confirmOrderShipmentAction(warehouseId, detail.order.id, {
        scannedParcelBarcodes: [...scannedBarcodes],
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("shipping.title")} — {detail.order.orderNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("shipping.subtitle")}</p>
        </div>
        <StatusBadge variant="success">{t(`statuses.${detail.order.status}`)}</StatusBadge>
      </div>

      <ErrorAlert variant="info" message={t("shipping.localBufferNote")} />
      {errorMessage ? <ErrorAlert message={errorMessage} /> : null}

      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <BarcodeScanInput
          label={t("shipping.scanParcelLabel")}
          placeholder={`${detail.order.orderNumber}-P1`}
          scanLabel={t("shipping.scanParcelLabel")}
          cameraLabel="QR"
          simulateLabel={t("picking.simulateScan")}
          matchedLabel={(label) => label}
          notFoundLabel={t("shipping.wrongOrderParcel")}
          options={(unscannedParcels.length > 0 ? unscannedParcels : activeParcels).map(
            (parcel) => ({
              id: parcel.parcelBarcode,
              label: `${parcel.parcelSequence}/${parcel.totalParcels} · ${parcel.parcelBarcode}`,
            }),
          )}
          value={scanValue}
          onSelectId={handleScanParcel}
        />

        <div className="space-y-2">
          {activeParcels.map((parcel) => {
            const isScanned = scannedBarcodes.includes(parcel.parcelBarcode);
            const parcelUnitCount = parcel.items.reduce((sum, item) => sum + item.quantity, 0);
            return (
              <div
                key={parcel.id}
                className="flex min-h-11 items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold">
                    {parcel.parcelSequence}/{parcel.totalParcels}
                  </span>
                  <span className="font-mono text-xs">{parcel.parcelBarcode}</span>
                  <span className="text-xs text-[var(--color-ink-muted)]">
                    ({parcel.expeditionBinCode} · {parcelUnitCount})
                  </span>
                </div>
                {isScanned ? (
                  <StatusBadge variant="success">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("shipping.scannedStatus")}
                    </span>
                  </StatusBadge>
                ) : (
                  <StatusBadge variant="neutral">{t("shipping.pendingStatus")}</StatusBadge>
                )}
              </div>
            );
          })}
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
            data-testid="confirm-shipment-button"
            disabled={pending || !allParcelsScanned}
            onClick={() => void handleConfirmShipment()}
          >
            <Truck className="h-4 w-4" aria-hidden="true" />
            <span>{t("shipping.confirmShipment")}</span>
          </Button>
        </div>
      </div>

      <LabelPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        mode="shipping_parcel"
        title={t("packing.printLabels")}
        items={activeParcels.map((parcel) => ({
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
        }))}
      />
    </div>
  );
}
