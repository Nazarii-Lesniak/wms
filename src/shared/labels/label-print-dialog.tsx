"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Download, Printer, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button, ErrorAlert, SelectField, TextField, Toast } from "@/shared/ui";
import {
  LABEL_MAX_COUNT_PER_SHEET,
  LABEL_MAX_HEIGHT_MM,
  LABEL_MAX_WIDTH_MM,
  LABEL_MIN_HEIGHT_MM,
  LABEL_MIN_WIDTH_MM,
  type LabelItemInput,
  type LabelLayout,
  type RenderedBarcodeMatrix,
  renderLabelSvg,
  validateLabelPrintRequest,
  wrapLabelLines,
} from "./barcode-svg";
import { generateLabelsPdf } from "./pdf-generator";

export interface LabelPrintDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly items: readonly LabelItemInput[];
  readonly warehouseId?: string;
  readonly title?: string;
  readonly mode?: "standard" | "shipping_parcel";
}

export interface LabelDialogStateInput {
  readonly selectedCount: number;
  readonly copiesPerItem: number;
  readonly isGenerating: boolean;
}

export interface LabelDialogResolvedState {
  readonly totalLabels: number;
  readonly exceedsCap: boolean;
  readonly showEmptyPreviewHint: boolean;
  readonly actionsDisabled: boolean;
}

export function resolveLabelDialogState(input: LabelDialogStateInput): LabelDialogResolvedState {
  const safeCopies =
    Number.isInteger(input.copiesPerItem) && input.copiesPerItem > 0 ? input.copiesPerItem : 0;
  const totalLabels = input.selectedCount * safeCopies;
  const exceedsCap = totalLabels > LABEL_MAX_COUNT_PER_SHEET;
  const showEmptyPreviewHint = input.selectedCount === 0;
  const actionsDisabled =
    input.selectedCount === 0 || safeCopies === 0 || exceedsCap || input.isGenerating;

  return {
    totalLabels,
    exceedsCap,
    showEmptyPreviewHint,
    actionsDisabled,
  };
}

interface LabelMetadataApiItem {
  readonly entityType: "sku" | "bin";
  readonly entityId: string;
  readonly primaryCode: string;
  readonly barcodeValue: string;
  readonly barcodeKind: "code128" | "qr";
  readonly displayName: string;
  readonly batchCode: string | null;
  readonly expiryDate: string | null;
}

function LabelSvgPreview({
  item,
  matrix,
}: {
  readonly item: LabelItemInput;
  readonly matrix: RenderedBarcodeMatrix;
}) {
  const isDuplicateTitle = item.title.trim().toLowerCase() === item.code.trim().toLowerCase();

  if (matrix.format === "qr" && matrix.qrSize && matrix.qrModules) {
    const size = matrix.qrSize;
    const quiet = 4;
    const total = size + quiet * 2;
    const rects: Array<{ key: string; x: number; y: number }> = [];
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (matrix.qrModules[row * size + col]) {
          rects.push({ key: `${row}-${col}`, x: col + quiet, y: row + quiet });
        }
      }
    }
    const secondaryRaw =
      item.kind === "shipping_parcel"
        ? [item.partnerName ?? "", item.expeditionBinCode ?? ""].filter(Boolean).join(" · ")
        : isDuplicateTitle
          ? ""
          : item.title;
    const secondaryLines = wrapLabelLines(secondaryRaw, 22, 2);
    const humanBarcode =
      item.kind === "shipping_parcel"
        ? matrix.encodedValue.slice(0, 24)
        : (item.barcode?.trim() || item.code).slice(0, 24);

    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 220 120"
        role="img"
        aria-label={item.code}
        className="w-full rounded border border-[var(--color-border)]"
      >
        <rect width="220" height="120" fill="#ffffff" />
        <svg
          x="10"
          y="10"
          width="82"
          height="82"
          viewBox={`0 0 ${total} ${total}`}
          fill="#111111"
          aria-hidden="true"
        >
          {rects.map((rect) => (
            <rect key={rect.key} x={rect.x} y={rect.y} width="1" height="1" />
          ))}
        </svg>
        <text x="102" y="24" fontFamily="sans-serif" fontSize="11" fontWeight="700" fill="#111111">
          {item.kind === "shipping_parcel" &&
          item.parcelSequence !== undefined &&
          item.totalParcels !== undefined
            ? `${item.orderNumber ?? item.title} · ${item.parcelSequence}/${item.totalParcels}`
            : item.code}
        </text>
        {secondaryLines.map((line, idx) => (
          <text
            key={line}
            x="102"
            y={39 + idx * 12}
            fontFamily="sans-serif"
            fontSize="9"
            fill="#333333"
          >
            {line}
          </text>
        ))}
        {item.batchCode ? (
          <text
            x="102"
            y={secondaryLines.length > 1 ? 68 : 58}
            fontFamily="sans-serif"
            fontSize="8.5"
            fill="#555555"
          >
            {item.expiryDate ? `${item.batchCode} · ${item.expiryDate}` : item.batchCode}
          </text>
        ) : null}
        <text x="51" y="106" textAnchor="middle" fontFamily="monospace" fontSize="8" fill="#111111">
          {humanBarcode}
        </text>
      </svg>
    );
  }

  const bits = matrix.code128Bits ?? "";
  const quiet = 10;
  const totalWidth = bits.length + quiet * 2;
  const barIndices: number[] = [];
  for (let index = 0; index < bits.length; index += 1) {
    if (bits[index] === "1") {
      barIndices.push(index);
    }
  }

  const secondaryRaw =
    item.kind === "shipping_parcel"
      ? [item.partnerName ?? "", item.expeditionBinCode ?? ""].filter(Boolean).join(" · ")
      : isDuplicateTitle
        ? ""
        : item.title;
  const secondaryLines = wrapLabelLines(secondaryRaw, 34, 2);
  const barcodeY = secondaryLines.length > 1 ? 48 : 38;
  const barcodeHeight = secondaryLines.length > 1 ? 44 : 52;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 220 120"
      role="img"
      aria-label={item.code}
      className="w-full rounded border border-[var(--color-border)]"
    >
      <rect width="220" height="120" fill="#ffffff" />
      <text x="12" y="18" fontFamily="sans-serif" fontSize="11" fontWeight="700" fill="#111111">
        {item.kind === "shipping_parcel" &&
        item.parcelSequence !== undefined &&
        item.totalParcels !== undefined
          ? `${item.orderNumber ?? item.title} · ${item.parcelSequence}/${item.totalParcels}`
          : item.code}
      </text>
      {secondaryLines.map((line, idx) => (
        <text
          key={line}
          x="12"
          y={31 + idx * 11}
          fontFamily="sans-serif"
          fontSize="8.5"
          fill="#333333"
        >
          {line}
        </text>
      ))}
      <svg
        x="12"
        y={barcodeY}
        width="196"
        height={barcodeHeight}
        viewBox={`0 0 ${totalWidth} 44`}
        preserveAspectRatio="none"
        fill="#111111"
        aria-hidden="true"
      >
        {barIndices.map((index) => (
          <rect key={index} x={index + quiet} y="0" width="1" height="44" />
        ))}
      </svg>
      <text x="110" y="110" textAnchor="middle" fontFamily="monospace" fontSize="9" fill="#111111">
        {matrix.encodedValue}
      </text>
    </svg>
  );
}

export function LabelPrintDialog({
  open,
  onOpenChange,
  items,
  warehouseId,
  title,
  mode = "standard",
}: LabelPrintDialogProps) {
  const t = useTranslations("labels");

  const initialPickerKind: "sku" | "bin" = items[0]?.kind === "bin" ? "bin" : "sku";
  const initialPreselectedCodesKey = items.map((entry) => entry.code).join("\u0000");

  const [layout, setLayout] = useState<LabelLayout>("thermal_58x40");
  const [parcelBarcodeFormat, setParcelBarcodeFormat] = useState<"code128" | "qr">("code128");
  const [widthInput, setWidthInput] = useState("58");
  const [heightInput, setHeightInput] = useState("40");
  const [copiesInput, setCopiesInput] = useState("1");
  const [pickerKind, setPickerKind] = useState<"sku" | "bin">(initialPickerKind);
  const [pickerSearch, setPickerSearch] = useState("");
  const [batchOverride, setBatchOverride] = useState("");
  const [expiryOverride, setExpiryOverride] = useState("");
  const [metadataItems, setMetadataItems] = useState<readonly LabelMetadataApiItem[]>([]);
  const [selectedMetadataKeys, setSelectedMetadataKeys] = useState<readonly string[]>([]);
  const [hasModifiedSelection, setHasModifiedSelection] = useState(false);
  const hasModifiedSelectionRef = useRef(false);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [widthError, setWidthError] = useState<string | undefined>(undefined);
  const [heightError, setHeightError] = useState<string | undefined>(undefined);
  const [copiesError, setCopiesError] = useState<string | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const showPickerColumn = Boolean(warehouseId && mode !== "shipping_parcel");

  useEffect(() => {
    if (!open) {
      hasModifiedSelectionRef.current = false;
      setHasModifiedSelection(false);
      setSelectedMetadataKeys([]);
      setPickerKind(initialPickerKind);
      setErrorMessage(null);
      return;
    }
    if (!hasModifiedSelectionRef.current) {
      setPickerKind(initialPickerKind);
    }
  }, [open, initialPickerKind]);

  useEffect(() => {
    if (!open || !showPickerColumn || !warehouseId) {
      return;
    }
    let cancelled = false;
    setPickerLoading(true);
    setPickerError(null);

    const params = new URLSearchParams({ entityType: pickerKind, limit: "50" });
    if (pickerSearch.trim()) {
      params.set("search", pickerSearch.trim());
    }

    fetch(`/api/w/${warehouseId}/inbound/labels/metadata?${params.toString()}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(t("pickerLoadFailed"));
        }
        return (await response.json()) as { items?: LabelMetadataApiItem[] };
      })
      .then((payload) => {
        if (!cancelled) {
          const loaded = payload.items ?? [];
          setMetadataItems(loaded);
          if (!hasModifiedSelectionRef.current && initialPreselectedCodesKey.length > 0) {
            const preselectedCodes = new Set(initialPreselectedCodesKey.split("\u0000"));
            const matchingKeys = loaded
              .filter((meta) => preselectedCodes.has(meta.primaryCode))
              .map((meta) => `${meta.entityType}:${meta.entityId}`);
            if (matchingKeys.length > 0) {
              setSelectedMetadataKeys(matchingKeys);
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPickerError(t("pickerLoadFailed"));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPickerLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    warehouseId,
    showPickerColumn,
    pickerKind,
    pickerSearch,
    initialPreselectedCodesKey,
    t,
  ]);

  const effectiveItems = useMemo<readonly LabelItemInput[]>(() => {
    if (showPickerColumn && (hasModifiedSelection || selectedMetadataKeys.length > 0)) {
      return metadataItems
        .filter((item) => selectedMetadataKeys.includes(`${item.entityType}:${item.entityId}`))
        .map((item) => ({
          kind: item.entityType,
          code: item.primaryCode,
          title: item.displayName,
          barcode: item.barcodeValue,
          batchCode:
            item.entityType === "sku" && batchOverride.trim()
              ? batchOverride.trim()
              : item.batchCode,
          expiryDate:
            item.entityType === "sku" && expiryOverride.trim()
              ? expiryOverride.trim()
              : item.expiryDate,
          copies: 1,
        }));
    }
    return items;
  }, [
    showPickerColumn,
    hasModifiedSelection,
    selectedMetadataKeys,
    metadataItems,
    batchOverride,
    expiryOverride,
    items,
  ]);

  const resolvedWidthMm =
    layout === "thermal_58x40" ? 58 : layout === "thermal_100x50" ? 100 : Number(widthInput);
  const resolvedHeightMm =
    layout === "thermal_58x40" ? 40 : layout === "thermal_100x50" ? 50 : Number(heightInput);

  const copiesPerItem = Number(copiesInput);
  const dialogState = resolveLabelDialogState({
    selectedCount: effectiveItems.length,
    copiesPerItem,
    isGenerating,
  });

  const previewItem = effectiveItems[0] ?? null;
  const previewSvg = useMemo(() => {
    if (!previewItem) {
      return null;
    }
    return renderLabelSvg({
      ...previewItem,
      ...(mode === "shipping_parcel" ? { preferredFormat: parcelBarcodeFormat } : {}),
    });
  }, [previewItem, mode, parcelBarcodeFormat]);

  function toggleMetadataSelection(key: string): void {
    hasModifiedSelectionRef.current = true;
    setHasModifiedSelection(true);
    setSelectedMetadataKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((item) => item !== key);
      }
      if (prev.length >= LABEL_MAX_COUNT_PER_SHEET) {
        return prev;
      }
      return [...prev, key];
    });
  }

  function handleSelectAllToggle(): void {
    hasModifiedSelectionRef.current = true;
    setHasModifiedSelection(true);
    const allKeys = metadataItems
      .slice(0, LABEL_MAX_COUNT_PER_SHEET)
      .map((meta) => `${meta.entityType}:${meta.entityId}`);
    const allSelected =
      allKeys.length > 0 && allKeys.every((key) => selectedMetadataKeys.includes(key));
    setSelectedMetadataKeys(allSelected ? [] : allKeys);
  }

  async function handleDownloadPdf(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setWidthError(undefined);
    setHeightError(undefined);
    setCopiesError(undefined);
    setSuccessMessage(null);

    const invalidDimsMsg = t("invalidDimensions", {
      minWidth: LABEL_MIN_WIDTH_MM,
      maxWidth: LABEL_MAX_WIDTH_MM,
      minHeight: LABEL_MIN_HEIGHT_MM,
      maxHeight: LABEL_MAX_HEIGHT_MM,
    });

    if (
      !Number.isFinite(resolvedWidthMm) ||
      resolvedWidthMm < LABEL_MIN_WIDTH_MM ||
      resolvedWidthMm > LABEL_MAX_WIDTH_MM
    ) {
      setWidthError(invalidDimsMsg);
    }
    if (
      !Number.isFinite(resolvedHeightMm) ||
      resolvedHeightMm < LABEL_MIN_HEIGHT_MM ||
      resolvedHeightMm > LABEL_MAX_HEIGHT_MM
    ) {
      setHeightError(invalidDimsMsg);
    }
    if (
      !Number.isInteger(copiesPerItem) ||
      copiesPerItem <= 0 ||
      copiesPerItem > LABEL_MAX_COUNT_PER_SHEET
    ) {
      const invalidCopiesMsg = t("invalidCopies", { maxCount: LABEL_MAX_COUNT_PER_SHEET });
      setCopiesError(invalidCopiesMsg);
      setErrorMessage(invalidCopiesMsg);
      return;
    }

    const preparedItems = effectiveItems.map((item) => ({
      ...item,
      copies: copiesPerItem,
      ...(mode === "shipping_parcel" ? { preferredFormat: parcelBarcodeFormat } : {}),
    }));

    const validation = validateLabelPrintRequest({
      layout,
      widthMm: resolvedWidthMm,
      heightMm: resolvedHeightMm,
      items: preparedItems,
    });

    if (!validation.ok) {
      const field = (validation.error.details as { readonly field?: string } | undefined)?.field;
      if (field === "dimensions" || field === "widthMm" || field === "heightMm") {
        setErrorMessage(invalidDimsMsg);
      } else if (field === "copies") {
        setErrorMessage(t("invalidCopies", { maxCount: LABEL_MAX_COUNT_PER_SHEET }));
      } else if (field === "maxLabels") {
        setErrorMessage(t("maxCountError", { maxCount: LABEL_MAX_COUNT_PER_SHEET }));
      } else if (field === "items") {
        setErrorMessage(
          preparedItems.length === 0
            ? t("noItemsError")
            : t("maxCountError", { maxCount: LABEL_MAX_COUNT_PER_SHEET }),
        );
      } else {
        setErrorMessage(t("pdfFailed"));
      }
      return;
    }

    setIsGenerating(true);
    try {
      const pdfBytes = await generateLabelsPdf(validation.value);
      const copyBuffer = new Uint8Array(pdfBytes.byteLength);
      copyBuffer.set(pdfBytes);
      const blob = new Blob([copyBuffer.buffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `wms-labels-${layout}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      setSuccessMessage(t("pdfSuccess"));
    } catch {
      setErrorMessage(t("pdfFailed"));
    } finally {
      setIsGenerating(false);
    }
  }

  const allVisibleSelected =
    metadataItems.length > 0 &&
    metadataItems
      .slice(0, LABEL_MAX_COUNT_PER_SHEET)
      .every((meta) => selectedMetadataKeys.includes(`${meta.entityType}:${meta.entityId}`));

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (isGenerating && !nextOpen) {
            return;
          }
          onOpenChange(nextOpen);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-xl focus:outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100vw-2rem)] sm:max-w-[820px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-lg)]">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border)] px-5 py-4">
              <div className="space-y-0.5">
                <Dialog.Title className="text-lg font-semibold text-[var(--color-ink)]">
                  {title ?? t("defaultTitle")}
                </Dialog.Title>
                <Dialog.Description className="text-sm text-[var(--color-ink-muted)]">
                  {t("description")}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={isGenerating}
                  aria-label={t("cancel")}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-ink-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)] disabled:pointer-events-none disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <form onSubmit={handleDownloadPdf} noValidate className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 md:overflow-visible">
                {errorMessage ? (
                  <div className="mb-4">
                    <ErrorAlert title={t("validationTitle")} message={errorMessage} />
                  </div>
                ) : null}
                {dialogState.exceedsCap ? (
                  <div className="mb-4">
                    <ErrorAlert
                      variant="warning"
                      title={t("validationTitle")}
                      message={t("maxCountError", { maxCount: LABEL_MAX_COUNT_PER_SHEET })}
                    />
                  </div>
                ) : null}

                <div
                  className={
                    showPickerColumn
                      ? "grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]"
                      : "grid grid-cols-1 gap-5 md:grid-cols-2"
                  }
                >
                  {showPickerColumn ? (
                    <div className="flex min-w-0 flex-col space-y-3">
                      <p className="text-xs font-semibold text-[var(--color-ink)]">
                        {t("pickerTitle", { maxCount: LABEL_MAX_COUNT_PER_SHEET })}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <SelectField
                          label={t("pickerKindLabel")}
                          value={pickerKind}
                          onChange={(event) => {
                            hasModifiedSelectionRef.current = true;
                            setPickerKind(event.target.value as "sku" | "bin");
                            setHasModifiedSelection(true);
                            setSelectedMetadataKeys([]);
                          }}
                          options={[
                            { value: "sku", label: t("pickerKindSku") },
                            { value: "bin", label: t("pickerKindBin") },
                          ]}
                        />
                        <TextField
                          label={t("pickerSearchPlaceholder")}
                          value={pickerSearch}
                          placeholder={t("pickerSearchPlaceholder")}
                          onChange={(event) => setPickerSearch(event.target.value)}
                        />
                      </div>

                      {pickerKind === "sku" ? (
                        <div className="grid grid-cols-2 gap-2">
                          <TextField
                            label={t("pickerBatchPlaceholder")}
                            value={batchOverride}
                            placeholder={t("pickerBatchPlaceholder")}
                            onChange={(event) => setBatchOverride(event.target.value)}
                          />
                          <TextField
                            label={t("expiryLabel")}
                            value={expiryOverride}
                            placeholder={t("pickerExpiryPlaceholder")}
                            onChange={(event) => setExpiryOverride(event.target.value)}
                          />
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between gap-2 border-y border-[var(--color-border)] py-2 text-xs">
                        <button
                          type="button"
                          onClick={handleSelectAllToggle}
                          disabled={metadataItems.length === 0}
                          className="font-medium text-[var(--color-accent-text)] hover:underline disabled:opacity-40"
                        >
                          {allVisibleSelected
                            ? t("clearSelection")
                            : t("selectAll", { count: metadataItems.length })}
                        </button>
                        <span className="font-medium text-[var(--color-ink-muted)] tabular-nums">
                          {t("selectedCount", {
                            selected: effectiveItems.length,
                            maxCount: LABEL_MAX_COUNT_PER_SHEET,
                          })}
                        </span>
                      </div>

                      {pickerLoading ? (
                        <p className="text-xs text-[var(--color-ink-muted)]">
                          {t("pickerLoading")}
                        </p>
                      ) : null}
                      {pickerError ? (
                        <ErrorAlert title={t("validationTitle")} message={pickerError} />
                      ) : null}

                      <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
                        {metadataItems.map((meta) => {
                          const key = `${meta.entityType}:${meta.entityId}`;
                          const checked = selectedMetadataKeys.includes(key);
                          return (
                            <label
                              key={key}
                              className="flex min-h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-xs text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleMetadataSelection(key)}
                                className="h-4 w-4 shrink-0"
                              />
                              <span className="shrink-0 font-mono font-semibold">
                                {meta.primaryCode}
                              </span>
                              <span className="truncate text-[var(--color-ink-muted)]">
                                {meta.displayName}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="flex min-w-0 flex-col space-y-3">
                    <SelectField
                      label={t("layoutLabel")}
                      value={layout}
                      onChange={(event) => {
                        const next = event.target.value as LabelLayout;
                        setLayout(next);
                        if (next === "thermal_58x40") {
                          setWidthInput("58");
                          setHeightInput("40");
                        } else if (next === "thermal_100x50") {
                          setWidthInput("100");
                          setHeightInput("50");
                        }
                      }}
                      options={[
                        { value: "thermal_58x40", label: t("layoutThermal58x40") },
                        { value: "thermal_100x50", label: t("layoutThermal100x50") },
                        {
                          value: "custom",
                          label: t("layoutCustom", {
                            minWidth: LABEL_MIN_WIDTH_MM,
                            maxWidth: LABEL_MAX_WIDTH_MM,
                            minHeight: LABEL_MIN_HEIGHT_MM,
                            maxHeight: LABEL_MAX_HEIGHT_MM,
                          }),
                        },
                        {
                          value: "a4_sheet",
                          label: t("layoutA4", { maxCount: LABEL_MAX_COUNT_PER_SHEET }),
                        },
                      ]}
                    />

                    {layout === "custom" || layout === "a4_sheet" ? (
                      <div className="grid grid-cols-2 gap-3">
                        <TextField
                          label={t("widthLabel")}
                          type="number"
                          unitSuffix="mm"
                          value={widthInput}
                          error={widthError}
                          onChange={(event) => setWidthInput(event.target.value)}
                        />
                        <TextField
                          label={t("heightLabel")}
                          type="number"
                          unitSuffix="mm"
                          value={heightInput}
                          error={heightError}
                          onChange={(event) => setHeightInput(event.target.value)}
                        />
                      </div>
                    ) : null}

                    {mode === "shipping_parcel" ? (
                      <SelectField
                        label={t("pickerKindLabel")}
                        value={parcelBarcodeFormat}
                        onChange={(event) =>
                          setParcelBarcodeFormat(event.target.value as "code128" | "qr")
                        }
                        options={[
                          { value: "code128", label: "Code128" },
                          { value: "qr", label: "QR" },
                        ]}
                      />
                    ) : null}

                    <TextField
                      label={t("copiesLabel")}
                      type="number"
                      min={1}
                      max={LABEL_MAX_COUNT_PER_SHEET}
                      value={copiesInput}
                      error={copiesError}
                      onChange={(event) => setCopiesInput(event.target.value)}
                    />

                    <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
                      {previewItem && previewSvg && !dialogState.showEmptyPreviewHint ? (
                        <>
                          <p className="mb-2 text-xs font-medium text-[var(--color-ink-muted)]">
                            {t("previewHeading", { format: previewSvg.format.toUpperCase() })}
                          </p>
                          <div className="mx-auto max-w-[280px]">
                            <LabelSvgPreview item={previewItem} matrix={previewSvg} />
                          </div>
                        </>
                      ) : (
                        <div className="flex min-h-[140px] flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-dashed border-[var(--color-border)] p-4 text-center text-xs text-[var(--color-ink-muted)]">
                          <span className="font-medium text-[var(--color-ink)]">
                            {t("emptyPreview")}
                          </span>
                          <span>{t("emptyPreviewPrompt")}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-auto flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onOpenChange(false)}
                  disabled={isGenerating}
                >
                  {t("cancel")}
                </Button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={dialogState.actionsDisabled}
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        window.print();
                      }
                    }}
                  >
                    <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t("printAction")}</span>
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    pending={isGenerating}
                    pendingLabel={t("pending")}
                    disabled={dialogState.actionsDisabled}
                    className="!bg-[#2563eb] !text-[#FFFFFF] hover:!bg-[#1d4ed8]"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t("downloadPdfWithCount", { count: effectiveItems.length })}</span>
                  </Button>
                </div>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Toast message={successMessage} variant="success" onDismiss={() => setSuccessMessage(null)} />
    </>
  );
}
