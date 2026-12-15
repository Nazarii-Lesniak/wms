"use client";

import { type FormEvent, useMemo, useState } from "react";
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
  readonly title?: string;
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
          {item.code}
        </text>
        <text x="104" y="50" fontFamily="sans-serif" fontSize="10" fill="#333333">
          {item.title.slice(0, 24)}
        </text>
        {item.batchCode ? (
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
        {item.code}
      </text>
      <text x="12" y="36" fontFamily="sans-serif" fontSize="9" fill="#444444">
        {item.title.slice(0, 28)}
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
  title = "Print Barcode Labels",
}: LabelPrintDialogProps) {
  const [layout, setLayout] = useState<LabelLayout>("thermal_58x40");
  const [widthInput, setWidthInput] = useState("58");
  const [heightInput, setHeightInput] = useState("40");
  const [copiesInput, setCopiesInput] = useState("1");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const resolvedWidthMm =
    layout === "thermal_58x40" ? 58 : layout === "thermal_100x50" ? 100 : Number(widthInput);
  const resolvedHeightMm =
    layout === "thermal_58x40" ? 40 : layout === "thermal_100x50" ? 50 : Number(heightInput);

  const copiesPerItem = Number(copiesInput);

  const previewItem = items[0] ?? null;
  const previewSvg = useMemo(() => {
    if (!previewItem) {
      return null;
    }
    return renderLabelSvg(previewItem);
  }, [previewItem]);

  async function handleDownloadPdf(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const preparedItems = items.map((item) => ({
      ...item,
      copies: Number.isInteger(copiesPerItem) && copiesPerItem > 0 ? copiesPerItem : item.copies,
    }));

    const validation = validateLabelPrintRequest({
      layout,
      widthMm: resolvedWidthMm,
      heightMm: resolvedHeightMm,
      items: preparedItems,
    });

    if (!validation.ok) {
      setErrorMessage(validation.error.message);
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
      setSuccessMessage("PDF labels generated locally.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Failed to generate PDF labels.");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        description="Vector Code128 / QR labels rendered locally in browser without blocking receiving."
        onSubmit={handleDownloadPdf}
        submitLabel="Download PDF"
        pendingLabel="Generating PDF..."
        cancelLabel="Close"
        pending={isGenerating}
      >
        <div className="space-y-4">
          {errorMessage ? <ErrorAlert title="Validation" message={errorMessage} /> : null}

          <SelectField
            label="Printer Layout"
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
              { value: "thermal_58x40", label: "Thermal 58 x 40 mm" },
              { value: "thermal_100x50", label: "Thermal 100 x 50 mm" },
              {
                value: "custom",
                label: `Custom (${LABEL_MIN_WIDTH_MM}..${LABEL_MAX_WIDTH_MM} x ${LABEL_MIN_HEIGHT_MM}..${LABEL_MAX_HEIGHT_MM} mm)`,
              },
              {
                value: "a4_sheet",
                label: `A4 Sheet Grid (<= ${LABEL_MAX_COUNT_PER_SHEET} labels)`,
              },
            ]}
          />

          {layout === "custom" || layout === "a4_sheet" ? (
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label="Width (mm)"
                type="number"
                value={widthInput}
                onChange={(event) => setWidthInput(event.target.value)}
              />
              <TextField
                label="Height (mm)"
                type="number"
                value={heightInput}
                onChange={(event) => setHeightInput(event.target.value)}
              />
            </div>
          ) : null}

          <TextField
            label="Copies per item"
            type="number"
            min={1}
            max={LABEL_MAX_COUNT_PER_SHEET}
            value={copiesInput}
            onChange={(event) => setCopiesInput(event.target.value)}
          />

          {previewItem && previewSvg ? (
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="mb-2 text-xs font-medium text-slate-600">
                Preview ({previewSvg.format.toUpperCase()})
              </p>
              <div className="mx-auto max-w-[260px]">
                <LabelSvgPreview item={previewItem} matrix={previewSvg} />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-md border border-dashed border-slate-300 p-3 text-xs text-slate-500">
              <span>No label selected for preview.</span>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </div>
          )}
        </div>
      </FormDialog>

      <Toast message={successMessage} variant="success" onDismiss={() => setSuccessMessage(null)} />
    </>
  );
}
