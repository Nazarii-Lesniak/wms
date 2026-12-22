"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Button, ErrorAlert, FormDialog, SelectField, TextField, Toast } from "@/shared/ui";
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
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 220 120"
        role="img"
        aria-label={item.code}
        className="w-full"
      >
        <rect width="220" height="120" fill="#ffffff" />
        <svg
          x="10"
          y="10"
          width="84"
          height="84"
          viewBox={`0 0 ${total} ${total}`}
          fill="#111111"
          aria-hidden="true"
        >
          {rects.map((rect) => (
            <rect key={rect.key} x={rect.x} y={rect.y} width="1" height="1" />
          ))}
        </svg>
        <text x="104" y="30" fontFamily="sans-serif" fontSize="11" fontWeight="700" fill="#111111">
          {item.kind === "shipping_parcel" &&
          item.parcelSequence !== undefined &&
          item.totalParcels !== undefined
            ? `${item.orderNumber ?? item.title} · ${item.parcelSequence}/${item.totalParcels}`
            : item.code}
        </text>
        <text x="104" y="50" fontFamily="sans-serif" fontSize="10" fill="#333333">
          {item.kind === "shipping_parcel"
            ? [item.partnerName ?? "", item.expeditionBinCode ?? ""]
                .filter(Boolean)
                .join(" · ")
                .slice(0, 24)
            : item.title.slice(0, 24)}
        </text>
        {item.kind === "shipping_parcel" ? (
          <text x="104" y="72" fontFamily="monospace" fontSize="9" fill="#444444">
            {matrix.encodedValue.slice(0, 24)}
          </text>
        ) : item.batchCode ? (
          <text x="104" y="72" fontFamily="sans-serif" fontSize="9" fill="#555555">
            {item.expiryDate ? `${item.batchCode} · ${item.expiryDate}` : item.batchCode}
          </text>
        ) : null}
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

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 220 120"
      role="img"
      aria-label={item.code}
      className="w-full"
    >
      <rect width="220" height="120" fill="#ffffff" />
      <text x="12" y="22" fontFamily="sans-serif" fontSize="11" fontWeight="700" fill="#111111">
        {item.kind === "shipping_parcel" &&
        item.parcelSequence !== undefined &&
        item.totalParcels !== undefined
          ? `${item.orderNumber ?? item.title} · ${item.parcelSequence}/${item.totalParcels}`
          : item.code}
      </text>
      <text x="12" y="36" fontFamily="sans-serif" fontSize="9" fill="#444444">
        {item.kind === "shipping_parcel"
          ? [item.partnerName ?? "", item.expeditionBinCode ?? ""]
              .filter(Boolean)
              .join(" · ")
              .slice(0, 28)
          : item.title.slice(0, 28)}
      </text>
      <svg
        x="12"
        y="44"
        width="196"
        height="50"
        viewBox={`0 0 ${totalWidth} 48`}
        preserveAspectRatio="none"
        fill="#111111"
        aria-hidden="true"
      >
        {barIndices.map((index) => (
          <rect key={index} x={index + quiet} y="0" width="1" height="48" />
        ))}
      </svg>
      <text x="110" y="108" textAnchor="middle" fontFamily="monospace" fontSize="9" fill="#111111">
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

  const [layout, setLayout] = useState<LabelLayout>("thermal_58x40");
  const [parcelBarcodeFormat, setParcelBarcodeFormat] = useState<"code128" | "qr">("code128");
  const [widthInput, setWidthInput] = useState("58");
  const [heightInput, setHeightInput] = useState("40");
  const [copiesInput, setCopiesInput] = useState("1");
  const [pickerKind, setPickerKind] = useState<"sku" | "bin">("sku");
  const [pickerSearch, setPickerSearch] = useState("");
  const [batchOverride, setBatchOverride] = useState("");
  const [expiryOverride, setExpiryOverride] = useState("");
  const [metadataItems, setMetadataItems] = useState<readonly LabelMetadataApiItem[]>([]);
  const [selectedMetadataKeys, setSelectedMetadataKeys] = useState<readonly string[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [widthError, setWidthError] = useState<string | undefined>(undefined);
  const [heightError, setHeightError] = useState<string | undefined>(undefined);
  const [copiesError, setCopiesError] = useState<string | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (!open || !warehouseId || mode === "shipping_parcel") {
      return;
    }
    let cancelled = false;
    setPickerLoading(true);
    setPickerError(null);

    const params = new URLSearchParams({ entityType: pickerKind, limit: "25" });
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
          setMetadataItems(payload.items ?? []);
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
  }, [open, warehouseId, mode, pickerKind, pickerSearch, t]);

  const effectiveItems = useMemo<readonly LabelItemInput[]>(() => {
    if (selectedMetadataKeys.length > 0) {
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
  }, [selectedMetadataKeys, metadataItems, batchOverride, expiryOverride, items]);

  const resolvedWidthMm =
    layout === "thermal_58x40" ? 58 : layout === "thermal_100x50" ? 100 : Number(widthInput);
  const resolvedHeightMm =
    layout === "thermal_58x40" ? 40 : layout === "thermal_100x50" ? 50 : Number(heightInput);

  const copiesPerItem = Number(copiesInput);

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

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={title ?? t("defaultTitle")}
        description={t("description")}
        onSubmit={handleDownloadPdf}
        submitLabel={t("submit")}
        pendingLabel={t("pending")}
        cancelLabel={t("cancel")}
        pending={isGenerating}
      >
        <div className="space-y-4">
          {errorMessage ? <ErrorAlert title={t("validationTitle")} message={errorMessage} /> : null}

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
                value={widthInput}
                error={widthError}
                onChange={(event) => setWidthInput(event.target.value)}
              />
              <TextField
                label={t("heightLabel")}
                type="number"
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
              onChange={(event) => setParcelBarcodeFormat(event.target.value as "code128" | "qr")}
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

          {warehouseId && mode !== "shipping_parcel" ? (
            <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
              <p className="text-xs font-medium text-[var(--color-ink)]">
                {t("pickerTitle", { maxCount: LABEL_MAX_COUNT_PER_SHEET })}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <SelectField
                  label={t("pickerKindLabel")}
                  value={pickerKind}
                  onChange={(event) => setPickerKind(event.target.value as "sku" | "bin")}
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
                    label={t("pickerExpiryPlaceholder")}
                    value={expiryOverride}
                    placeholder={t("pickerExpiryPlaceholder")}
                    onChange={(event) => setExpiryOverride(event.target.value)}
                  />
                </div>
              ) : null}
              {pickerLoading ? (
                <p className="text-xs text-[var(--color-ink-muted)]">{t("pickerLoading")}</p>
              ) : null}
              {pickerError ? (
                <ErrorAlert title={t("validationTitle")} message={pickerError} />
              ) : null}
              {metadataItems.length > 0 ? (
                <div className="max-h-32 space-y-1 overflow-y-auto pt-1">
                  {metadataItems.map((meta) => {
                    const key = `${meta.entityType}:${meta.entityId}`;
                    const checked = selectedMetadataKeys.includes(key);
                    return (
                      <label
                        key={key}
                        className="flex min-h-9 cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMetadataSelection(key)}
                        />
                        <span className="font-mono font-medium">{meta.primaryCode}</span>
                        <span className="truncate text-[var(--color-ink-muted)]">
                          {meta.displayName}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {previewItem && previewSvg ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
              <p className="mb-2 text-xs font-medium text-[var(--color-ink-muted)]">
                {t("previewHeading", { format: previewSvg.format.toUpperCase() })}
              </p>
              <div className="mx-auto max-w-[260px]">
                <LabelSvgPreview item={previewItem} matrix={previewSvg} />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] p-3 text-xs text-[var(--color-ink-muted)]">
              <span>{t("emptyPreview")}</span>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                {t("done")}
              </Button>
            </div>
          )}
        </div>
      </FormDialog>

      <Toast message={successMessage} variant="success" onDismiss={() => setSuccessMessage(null)} />
    </>
  );
}
