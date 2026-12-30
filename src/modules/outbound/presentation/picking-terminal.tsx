"use client";

import { AlertTriangle, CheckCircle2, PackageCheck, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  BarcodeScanInput,
  Button,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
} from "@/shared/ui";
import type { OutboundOrderDetailAllocation, OutboundOrderDetailDto } from "../application/types";
import { SHORT_SHIP_REASON_CODES, sortPickStopsBySnakeRoute } from "../domain";
import {
  confirmPickShortShipAction,
  dropoffOrderToPackingAction,
  recordPickTransferAction,
  reportShortPickAction,
} from "./actions";
import { mapOutboundActionError } from "./outbound-error-mapper";

export interface PackingBinOption {
  readonly id: string;
  readonly code: string;
}

export interface PickingTerminalProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly initialDetail: OutboundOrderDetailDto;
  readonly packingBins: readonly PackingBinOption[];
}

export function PickingTerminal({
  warehouseId,
  locale,
  initialDetail,
  packingBins,
}: PickingTerminalProps) {
  const t = useTranslations("outbound");
  const router = useRouter();
  const [detail, setDetail] = useState<OutboundOrderDetailDto>(initialDetail);

  const storageStops = useMemo(() => {
    const raw = detail.allocations
      .filter((allocation) => allocation.stage === "allocated_storage")
      .map((allocation) => ({
        ...allocation,
        canonicalAddress: allocation.canonicalAddress ?? allocation.locationId,
      }));
    return sortPickStopsBySnakeRoute(raw);
  }, [detail.allocations]);

  const inCartAllocations = useMemo(
    () => detail.allocations.filter((allocation) => allocation.stage === "in_cart"),
    [detail.allocations],
  );

  const [selectedStopId, setSelectedStopId] = useState<string>(storageStops[0]?.id ?? "");
  const activeStop: (OutboundOrderDetailAllocation & { readonly canonicalAddress: string }) | null =
    storageStops.find((stop) => stop.id === selectedStopId) ?? storageStops[0] ?? null;

  const [scannedBinId, setScannedBinId] = useState<string>(activeStop?.locationId ?? "");
  const [scannedItemKey, setScannedItemKey] = useState<string>(
    activeStop ? `${activeStop.skuId}|${activeStop.batchId ?? ""}` : "",
  );
  const [pickQuantity, setPickQuantity] = useState<string>(
    activeStop ? String(activeStop.quantity) : "1",
  );
  const [shortPickStopId, setShortPickStopId] = useState<string | null>(null);
  const [foundQuantity, setFoundQuantity] = useState<string>("0");
  const [shortShipReasonCode, setShortShipReasonCode] = useState<string>(
    SHORT_SHIP_REASON_CODES[0] ?? "insufficient_stock",
  );
  const [packingBinId, setPackingBinId] = useState<string>(
    packingBins.length === 1 ? (packingBins[0]?.id ?? "") : "",
  );
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const isCancelled = detail.order.status === "cancelled";
  const allPickedToCart = storageStops.length === 0 && inCartAllocations.length > 0;
  const totalRequestedQuantity = detail.lines.reduce(
    (sum, line) => sum + line.requestedQuantity,
    0,
  );
  const totalPickedQuantity = inCartAllocations.reduce((sum, item) => sum + item.quantity, 0);
  const needsShortShipOrAutoCancel =
    !isCancelled &&
    storageStops.length === 0 &&
    !detail.order.isShortShipped &&
    totalPickedQuantity < totalRequestedQuantity;
  const [shortShipExplanation, setShortShipExplanation] = useState("");

  async function reloadOrderDetail() {
    const response = await fetch(`/api/w/${warehouseId}/outbound/orders/${detail.order.id}`, {
      cache: "no-store",
    });
    if (response.status >= 200 && response.status < 300) {
      const nextDetail = (await response.json()) as OutboundOrderDetailDto;
      if (nextDetail?.order) {
        setDetail(nextDetail);
        const nextStorage = sortPickStopsBySnakeRoute(
          nextDetail.allocations
            .filter((item) => item.stage === "allocated_storage")
            .map((item) => ({
              ...item,
              canonicalAddress: item.canonicalAddress ?? item.locationId,
            })),
        );
        const nextFirst = nextStorage[0];
        if (nextFirst) {
          setSelectedStopId(nextFirst.id);
          setScannedBinId(nextFirst.locationId);
          setScannedItemKey(`${nextFirst.skuId}|${nextFirst.batchId ?? ""}`);
          setPickQuantity(String(nextFirst.quantity));
        } else {
          setSelectedStopId("");
          setScannedBinId("");
          setScannedItemKey("");
          setPickQuantity("1");
        }
      }
    }
    router.refresh();
  }

  async function handleConfirmPick() {
    if (!activeStop || isCancelled) return;
    setPending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const parsedQuantity = Number.parseInt(pickQuantity, 10);
      const [parsedSkuId, parsedBatchId] = scannedItemKey.split("|");
      const result = await recordPickTransferAction(warehouseId, detail.order.id, {
        allocationId: activeStop.id,
        scannedBinId: scannedBinId || activeStop.locationId,
        scannedSkuId: parsedSkuId || activeStop.skuId,
        scannedBatchId: scannedItemKey ? parsedBatchId || null : activeStop.batchId,
        quantity: Number.isNaN(parsedQuantity) ? activeStop.quantity : parsedQuantity,
      });
      if (!result.ok) {
        setErrorMessage(mapOutboundActionError(t as never, result));
        return;
      }
      setStatusMessage(t("picking.pickedSuccess"));
      await reloadOrderDetail();
    } finally {
      setPending(false);
    }
  }

  async function handleReportShortPick() {
    if (!shortPickStopId || isCancelled) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const parsedQuantity = Number.parseInt(foundQuantity, 10);
      const result = await reportShortPickAction(warehouseId, detail.order.id, {
        allocationId: shortPickStopId,
        foundQuantity: Number.isNaN(parsedQuantity) ? 0 : parsedQuantity,
      });
      if (!result.ok) {
        setErrorMessage(mapOutboundActionError(t as never, result));
        return;
      }
      setShortPickStopId(null);
      await reloadOrderDetail();
    } finally {
      setPending(false);
    }
  }

  async function handleShortShipConfirm() {
    if (isCancelled) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await confirmPickShortShipAction(warehouseId, detail.order.id, {
        reasonCode: shortShipReasonCode,
        reasonExplanation: shortShipExplanation.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(mapOutboundActionError(t as never, result));
        return;
      }
      await reloadOrderDetail();
    } finally {
      setPending(false);
    }
  }

  async function handleDropoffPacking() {
    if (!packingBinId || isCancelled) return;
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await dropoffOrderToPackingAction(warehouseId, detail.order.id, {
        packingBinId,
      });
      if (!result.ok) {
        setErrorMessage(mapOutboundActionError(t as never, result));
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/tasks`);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">
            {t("picking.title")} — {detail.order.orderNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("picking.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          {detail.order.isVip ? <StatusBadge variant="warning">{t("vipBadge")}</StatusBadge> : null}
          <StatusBadge variant={isCancelled ? "danger" : "info"}>
            {t(`statuses.${detail.order.status}`)}
          </StatusBadge>
        </div>
      </div>

      {isCancelled ? (
        <div
          data-testid="order-cancelled-banner"
          className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-surface)] p-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-danger)]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <span>{t("statuses.cancelled")}</span>
          </div>
          <Link
            href={`/${locale}/w/${warehouseId}/tasks`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)]"
          >
            {t("picking.activeCart")} →
          </Link>
        </div>
      ) : null}

      {errorMessage ? <ErrorAlert message={errorMessage} /> : null}
      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-success)]/40 bg-[var(--color-success-surface)] px-4 py-3 text-sm text-[var(--color-success)]">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <h2 className="text-sm font-semibold text-[var(--color-ink)]">
          {t("picking.sourceBinLabel")} ({storageStops.length})
        </h2>
        <div className="space-y-2">
          {storageStops.map((stop, index) => (
            <button
              key={stop.id}
              type="button"
              disabled={isCancelled}
              onClick={() => {
                setSelectedStopId(stop.id);
                setScannedBinId(stop.locationId);
                setScannedItemKey(`${stop.skuId}|${stop.batchId ?? ""}`);
                setPickQuantity(String(stop.quantity));
              }}
              className={`flex min-h-11 w-full items-center justify-between rounded-[var(--radius-md)] border px-3 py-2 text-left text-sm ${
                activeStop?.id === stop.id
                  ? "border-[var(--color-accent)] bg-[var(--color-surface-muted)]"
                  : "border-[var(--color-border)] bg-[var(--color-surface)]"
              }`}
            >
              <div>
                <span className="font-mono font-semibold">
                  #{index + 1} · {stop.canonicalAddress}
                </span>
                <span aria-hidden="true" className="mx-1.5 text-[var(--color-ink-muted)]">
                  ·
                </span>
                <span className="text-xs text-[var(--color-ink-muted)]">
                  {stop.skuCode}
                  {stop.batchNumber ? ` · ${stop.batchNumber}` : ""}
                </span>
              </div>
              <span className="font-mono font-semibold">{stop.quantity}</span>
            </button>
          ))}
        </div>
      </div>

      {activeStop && !isCancelled ? (
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <BarcodeScanInput
            label={t("picking.scanSourceLabel")}
            placeholder={activeStop.canonicalAddress}
            scanLabel={t("picking.scanBinAction")}
            cameraLabel="QR"
            simulateLabel={t("picking.simulateScan")}
            matchedLabel={(address) => address}
            notFoundLabel={activeStop.canonicalAddress}
            options={Array.from(
              new Map(
                storageStops.map((stop) => [
                  stop.locationId,
                  { id: stop.locationId, label: stop.canonicalAddress },
                ]),
              ).values(),
            )}
            value={scannedBinId}
            onSelectId={setScannedBinId}
          />

          <BarcodeScanInput
            label={t("picking.scanSkuLabel")}
            placeholder={
              activeStop.batchNumber
                ? `${activeStop.skuCode} · ${activeStop.batchNumber}`
                : activeStop.skuCode
            }
            scanLabel={t("picking.scanSkuAction")}
            cameraLabel="QR"
            simulateLabel={t("picking.simulateScan")}
            matchedLabel={(itemLabel) => itemLabel}
            notFoundLabel={activeStop.skuCode}
            options={Array.from(
              new Map(
                storageStops.map((stop) => {
                  const key = `${stop.skuId}|${stop.batchId ?? ""}`;
                  return [
                    key,
                    {
                      id: key,
                      label: stop.batchNumber
                        ? `${stop.skuCode} · ${stop.batchNumber}`
                        : stop.skuCode,
                    },
                  ] as const;
                }),
              ).values(),
            )}
            value={scannedItemKey}
            onSelectId={setScannedItemKey}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label={t("picking.quantityLabel")}
              type="number"
              min={1}
              max={activeStop.quantity}
              value={pickQuantity}
              onChange={(event) => setPickQuantity(event.target.value)}
              className="min-h-11"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              data-testid="confirm-pick-button"
              disabled={pending}
              onClick={() => void handleConfirmPick()}
            >
              <ScanBarcode className="h-4 w-4" aria-hidden="true" />
              <span>{t("picking.confirmPick")}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={pending}
              onClick={() => {
                setShortPickStopId(activeStop.id);
                setFoundQuantity("0");
              }}
            >
              {t("picking.reportShortPick")}
            </Button>
          </div>
        </div>
      ) : null}

      {shortPickStopId && !isCancelled ? (
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] p-4">
          <TextField
            label={t("picking.actualPickedLabel")}
            type="number"
            min={0}
            value={foundQuantity}
            onChange={(event) => setFoundQuantity(event.target.value)}
            className="min-h-11"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              disabled={pending}
              onClick={() => void handleReportShortPick()}
            >
              {t("picking.reportShortPick")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => setShortPickStopId(null)}
            >
              {t("form.cancel")}
            </Button>
          </div>
        </div>
      ) : null}

      {needsShortShipOrAutoCancel ? (
        <div
          data-testid="short-ship-confirm-panel"
          className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4"
        >
          <SelectField
            label={t("picking.shortPickReasonLabel")}
            value={shortShipReasonCode}
            onChange={(event) => setShortShipReasonCode(event.target.value)}
            options={SHORT_SHIP_REASON_CODES.map((code) => ({
              value: code,
              label: t(`reasonCodes.${code}`),
            }))}
            className="min-h-11"
          />
          <TextField
            label={t("picking.shortPickExplanationLabel")}
            value={shortShipExplanation}
            onChange={(event) => setShortShipExplanation(event.target.value)}
            className="min-h-11"
          />
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            disabled={pending}
            onClick={() => void handleShortShipConfirm()}
          >
            {t("picking.shortShipConfirm")}
          </Button>
        </div>
      ) : null}

      {!isCancelled && allPickedToCart && !needsShortShipOrAutoCancel ? (
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-success)]/40 bg-[var(--color-success-surface)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-success)]">
            <PackageCheck className="h-5 w-5" aria-hidden="true" />
            <span>{t("picking.allStopsPicked")}</span>
          </div>
          <SelectField
            label={t("picking.packingBinLabel")}
            value={packingBinId}
            onChange={(event) => setPackingBinId(event.target.value)}
            options={packingBins.map((bin) => ({ value: bin.id, label: bin.code }))}
            className="min-h-11"
          />
          <Button
            type="button"
            className="min-h-11"
            disabled={pending || !packingBinId}
            onClick={() => void handleDropoffPacking()}
          >
            {t("picking.dropoffPacking")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
