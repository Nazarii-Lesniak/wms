import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const LABEL_MIN_WIDTH_MM = 30;
export const LABEL_MAX_WIDTH_MM = 210;
export const LABEL_MIN_HEIGHT_MM = 20;
export const LABEL_MAX_HEIGHT_MM = 297;
export const LABEL_MAX_COUNT_PER_SHEET = 50;

export type LabelLayout = "thermal_58x40" | "thermal_100x50" | "custom" | "a4_sheet";
export type LabelEntityKind = "sku" | "bin" | "shipping_parcel";
export type BarcodeFormat = "code128" | "qr";

export interface LabelItemInput {
  kind: LabelEntityKind;
  code: string;
  title: string;
  barcode: string | null;
  batchCode: string | null;
  expiryDate: string | null;
  copies: number;
  preferredFormat?: BarcodeFormat;
  parcelSequence?: number;
  totalParcels?: number;
  orderNumber?: string;
  partnerName?: string;
  expeditionBinCode?: string | null;
}

export function sanitizeLabelText(value: string): string {
  // Strip C0/DEL control characters and normalize whitespace before SVG/PDF escaping.
  let cleaned = "";
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if ((code >= 0 && code <= 31) || code === 127) {
      continue;
    }
    cleaned += ch;
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

export interface LabelPrintRequest {
  layout: LabelLayout;
  widthMm: number;
  heightMm: number;
  items: readonly LabelItemInput[];
}

export interface StructuredBatchQrPayload {
  skuCode: string;
  batchCode: string;
  expiryDate: string | null;
}

export interface RenderedBarcodeMatrix {
  format: BarcodeFormat;
  encodedValue: string;
  // For code128: binary string of "1"/"0" bars; for qr: flat 0/1 grid of size x size.
  code128Bits?: string;
  qrSize?: number;
  qrModules?: readonly number[];
  svgMarkup: string;
}

export function buildStructuredBatchQrPayload(input: StructuredBatchQrPayload): string {
  return JSON.stringify({
    v: 1,
    sku: input.skuCode,
    batch: input.batchCode,
    expiry: input.expiryDate,
  });
}

export function parseStructuredBatchQrPayload(raw: string): StructuredBatchQrPayload | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (
      parsed.v === 1 &&
      typeof parsed.sku === "string" &&
      parsed.sku.length > 0 &&
      typeof parsed.batch === "string" &&
      parsed.batch.length > 0
    ) {
      return {
        skuCode: parsed.sku,
        batchCode: parsed.batch,
        expiryDate: typeof parsed.expiry === "string" ? parsed.expiry : null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function validateLabelPrintRequest(
  request: LabelPrintRequest,
): Result<LabelPrintRequest, AppError> {
  if (!Number.isFinite(request.widthMm) || !Number.isFinite(request.heightMm)) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "Label dimensions must be finite numbers in millimeters.",
        {
          field: "dimensions",
        },
      ),
    );
  }

  if (
    request.widthMm < LABEL_MIN_WIDTH_MM ||
    request.widthMm > LABEL_MAX_WIDTH_MM ||
    request.heightMm < LABEL_MIN_HEIGHT_MM ||
    request.heightMm > LABEL_MAX_HEIGHT_MM
  ) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        `Label dimensions must be between ${LABEL_MIN_WIDTH_MM}..${LABEL_MAX_WIDTH_MM} mm wide and ${LABEL_MIN_HEIGHT_MM}..${LABEL_MAX_HEIGHT_MM} mm tall.`,
        {
          field: "dimensions",
          minWidthMm: LABEL_MIN_WIDTH_MM,
          maxWidthMm: LABEL_MAX_WIDTH_MM,
          minHeightMm: LABEL_MIN_HEIGHT_MM,
          maxHeightMm: LABEL_MAX_HEIGHT_MM,
        },
      ),
    );
  }

  if (request.items.length === 0) {
    return err(
      createAppError("VALIDATION_ERROR", "At least one label item is required.", {
        field: "items",
      }),
    );
  }

  let totalCopies = 0;
  for (const item of request.items) {
    if (!Number.isInteger(item.copies) || item.copies < 1) {
      return err(
        createAppError("VALIDATION_ERROR", "Label copy count must be a positive integer.", {
          field: "copies",
        }),
      );
    }
    totalCopies += item.copies;
  }

  if (totalCopies > LABEL_MAX_COUNT_PER_SHEET) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        `A single print batch cannot exceed ${LABEL_MAX_COUNT_PER_SHEET} labels.`,
        { field: "maxLabels", maxLabels: LABEL_MAX_COUNT_PER_SHEET, totalCopies },
      ),
    );
  }

  return ok(request);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function truncateText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(1, maxLength - 1))}…`;
}

function encodeCode128Bits(value: string): string {
  // Code128 only supports printable ASCII (0x20..0x7E); strip non-ASCII so JsBarcode never throws.
  const asciiOnly = value.replace(/[^\x20-\x7E]/g, "").trim();
  const safeValue = asciiOnly || "0";
  const output: { encodings?: Array<{ data?: string }> } = {};
  JsBarcode(output, safeValue, { format: "CODE128" });
  const data = output.encodings?.[0]?.data;
  if (typeof data === "string" && data.length > 0) {
    return data;
  }
  return "110100100001100010110001100010110011101011";
}

export function renderLabelSvg(item: {
  kind: LabelEntityKind;
  code: string;
  title: string;
  barcode: string | null;
  batchCode: string | null;
  expiryDate: string | null;
  preferredFormat?: BarcodeFormat;
  parcelSequence?: number;
  totalParcels?: number;
  orderNumber?: string;
  partnerName?: string;
  expeditionBinCode?: string | null;
}): RenderedBarcodeMatrix {
  if (item.kind === "shipping_parcel") {
    const parcelLabel =
      item.parcelSequence !== undefined && item.totalParcels !== undefined
        ? `${item.parcelSequence}/${item.totalParcels}`
        : "";
    const orderText = escapeXml(
      truncateText(sanitizeLabelText(item.orderNumber ?? item.title), 24),
    );
    const partnerText = escapeXml(truncateText(sanitizeLabelText(item.partnerName ?? ""), 28));
    const binText = item.expeditionBinCode
      ? escapeXml(truncateText(sanitizeLabelText(item.expeditionBinCode), 20))
      : "";
    const barcodeValue = sanitizeLabelText(item.barcode ?? item.code) || "PARCEL";
    const encodedSafe = escapeXml(truncateText(barcodeValue, 28));
    const parcelBadge = escapeXml(parcelLabel);

    if (item.preferredFormat === "qr") {
      const qr = QRCode.create(barcodeValue, { errorCorrectionLevel: "M" });
      const size = qr.modules.size;
      const modules = Array.from(qr.modules.data);
      const quietZone = 4;
      const total = size + quietZone * 2;
      const rects: string[] = [];
      for (let row = 0; row < size; row += 1) {
        for (let col = 0; col < size; col += 1) {
          if (modules[row * size + col]) {
            rects.push(
              `<rect x="${col + quietZone}" y="${row + quietZone}" width="1" height="1" />`,
            );
          }
        }
      }
      const svgMarkup = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" role="img" aria-label="${encodedSafe}">`,
        `<rect width="220" height="120" fill="#ffffff" />`,
        `<svg x="10" y="12" width="84" height="84" viewBox="0 0 ${total} ${total}" fill="#111111">${rects.join("")}</svg>`,
        `<text x="104" y="28" font-family="sans-serif" font-size="12" font-weight="700" fill="#111111">${orderText}${parcelBadge ? ` · ${parcelBadge}` : ""}</text>`,
        `<text x="104" y="48" font-family="sans-serif" font-size="9" fill="#333333">${partnerText}</text>`,
        binText
          ? `<text x="104" y="68" font-family="sans-serif" font-size="9" fill="#555555">${binText}</text>`
          : "",
        `<text x="104" y="90" font-family="monospace" font-size="8" fill="#111111">${encodedSafe}</text>`,
        `</svg>`,
      ].join("");

      return {
        format: "qr",
        encodedValue: barcodeValue,
        qrSize: size,
        qrModules: modules,
        svgMarkup,
      };
    }

    const bits = encodeCode128Bits(barcodeValue);
    const quiet = 10;
    const totalWidth = bits.length + quiet * 2;
    const barRects: string[] = [];
    for (let index = 0; index < bits.length; index += 1) {
      if (bits[index] === "1") {
        barRects.push(`<rect x="${index + quiet}" y="0" width="1" height="44" />`);
      }
    }
    const headerLine = [orderText, parcelBadge].filter(Boolean).join(" · ");
    const subLine = [partnerText, binText].filter(Boolean).join(" · ");
    const svgMarkup = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" role="img" aria-label="${encodedSafe}">`,
      `<rect width="220" height="120" fill="#ffffff" />`,
      `<text x="12" y="20" font-family="sans-serif" font-size="11" font-weight="700" fill="#111111">${headerLine}</text>`,
      `<text x="12" y="34" font-family="sans-serif" font-size="9" fill="#444444">${subLine}</text>`,
      `<svg x="12" y="42" width="196" height="48" viewBox="0 0 ${totalWidth} 44" preserveAspectRatio="none" fill="#111111">${barRects.join("")}</svg>`,
      `<text x="110" y="106" text-anchor="middle" font-family="monospace" font-size="9" fill="#111111">${encodedSafe}</text>`,
      `</svg>`,
    ].join("");

    return {
      format: "code128",
      encodedValue: barcodeValue,
      code128Bits: bits,
      svgMarkup,
    };
  }

  const hasBatch =
    item.kind === "sku" && Boolean(item.batchCode && item.batchCode.trim().length > 0);
  const titleText = escapeXml(truncateText(sanitizeLabelText(item.title), 28));
  const codeText = escapeXml(truncateText(sanitizeLabelText(item.code), 26));

  if (hasBatch && item.batchCode) {
    const payload = buildStructuredBatchQrPayload({
      skuCode: item.code,
      batchCode: item.batchCode.trim(),
      expiryDate: item.expiryDate,
    });
    const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
    const size = qr.modules.size;
    const modules = Array.from(qr.modules.data);
    const quietZone = 4;
    const total = size + quietZone * 2;
    const rects: string[] = [];

    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (modules[row * size + col]) {
          rects.push(`<rect x="${col + quietZone}" y="${row + quietZone}" width="1" height="1" />`);
        }
      }
    }

    const batchLine = escapeXml(
      truncateText(item.expiryDate ? `${item.batchCode} · ${item.expiryDate}` : item.batchCode, 28),
    );
    const svgMarkup = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" role="img" aria-label="${codeText}">`,
      `<rect width="220" height="120" fill="#ffffff" />`,
      `<svg x="10" y="10" width="84" height="84" viewBox="0 0 ${total} ${total}" fill="#111111">${rects.join("")}</svg>`,
      `<text x="104" y="30" font-family="sans-serif" font-size="11" font-weight="700" fill="#111111">${codeText}</text>`,
      `<text x="104" y="50" font-family="sans-serif" font-size="10" fill="#333333">${titleText}</text>`,
      `<text x="104" y="72" font-family="sans-serif" font-size="9" fill="#555555">${batchLine}</text>`,
      `</svg>`,
    ].join("");

    return {
      format: "qr",
      encodedValue: payload,
      qrSize: size,
      qrModules: modules,
      svgMarkup,
    };
  }

  const encodedValue = item.barcode?.trim() || item.code.trim();
  const bits = encodeCode128Bits(encodedValue);
  const quiet = 10;
  const totalWidth = bits.length + quiet * 2;
  const barRects: string[] = [];
  for (let index = 0; index < bits.length; index += 1) {
    if (bits[index] === "1") {
      barRects.push(`<rect x="${index + quiet}" y="0" width="1" height="48" />`);
    }
  }

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" role="img" aria-label="${codeText}">`,
    `<rect width="220" height="120" fill="#ffffff" />`,
    `<text x="12" y="22" font-family="sans-serif" font-size="11" font-weight="700" fill="#111111">${codeText}</text>`,
    `<text x="12" y="36" font-family="sans-serif" font-size="9" fill="#444444">${titleText}</text>`,
    `<svg x="12" y="44" width="196" height="50" viewBox="0 0 ${totalWidth} 48" preserveAspectRatio="none" fill="#111111">${barRects.join("")}</svg>`,
    `<text x="110" y="108" text-anchor="middle" font-family="monospace" font-size="9" fill="#111111">${escapeXml(truncateText(encodedValue, 28))}</text>`,
    `</svg>`,
  ].join("");

  return {
    format: "code128",
    encodedValue,
    code128Bits: bits,
    svgMarkup,
  };
}
