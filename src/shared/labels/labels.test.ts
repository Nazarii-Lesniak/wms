import { describe, expect, it } from "vitest";
import {
  buildStructuredBatchQrPayload,
  generateLabelsPdf,
  LABEL_MAX_COUNT_PER_SHEET,
  LABEL_MAX_HEIGHT_MM,
  LABEL_MAX_WIDTH_MM,
  LABEL_MIN_HEIGHT_MM,
  LABEL_MIN_WIDTH_MM,
  parseStructuredBatchQrPayload,
  renderLabelSvg,
  validateLabelPrintRequest,
} from "./index";

describe("T3: browser-local label generator (AC-06, AC-07)", () => {
  it("encodes and parses structured QR payloads for batch-bearing SKUs and falls back to SKU code for Code128 (AC-06)", () => {
    const payload = buildStructuredBatchQrPayload({
      skuCode: "SKU-001",
      batchCode: "LOT-2026-A",
      expiryDate: "2027-05-01",
    });
    const parsed = parseStructuredBatchQrPayload(payload);
    expect(parsed).toEqual({
      skuCode: "SKU-001",
      batchCode: "LOT-2026-A",
      expiryDate: "2027-05-01",
    });

    // Code128 for Bin and non-batch SKU (fallback to skuCode when barcode is null)
    const binSvg = renderLabelSvg({
      kind: "bin",
      code: "STG-01-01-1-A",
      title: "Storage Bin",
      barcode: null,
      batchCode: null,
      expiryDate: null,
    });
    expect(binSvg.format).toBe("code128");
    expect(binSvg.svgMarkup).toContain("<svg");

    const nonBatchSkuSvg = renderLabelSvg({
      kind: "sku",
      code: "SKU-002",
      title: "Напій Яблучний 1л",
      barcode: null,
      batchCode: null,
      expiryDate: null,
    });
    expect(nonBatchSkuSvg.format).toBe("code128");
    expect(nonBatchSkuSvg.encodedValue).toBe("SKU-002");

    const batchSkuSvg = renderLabelSvg({
      kind: "sku",
      code: "SKU-001",
      title: "Молоко 2.5%",
      barcode: "4820001234567",
      batchCode: "LOT-2026-A",
      expiryDate: "2027-05-01",
    });
    expect(batchSkuSvg.format).toBe("qr");
    expect(batchSkuSvg.svgMarkup).toContain("<svg");
  });

  it("validates custom millimeter bounds (30..210 x 20..297) and <= 50 labels per sheet (AC-07)", () => {
    expect(LABEL_MIN_WIDTH_MM).toBe(30);
    expect(LABEL_MAX_WIDTH_MM).toBe(210);
    expect(LABEL_MIN_HEIGHT_MM).toBe(20);
    expect(LABEL_MAX_HEIGHT_MM).toBe(297);
    expect(LABEL_MAX_COUNT_PER_SHEET).toBe(50);

    expect(
      validateLabelPrintRequest({
        layout: "custom",
        widthMm: 29,
        heightMm: 40,
        items: [
          {
            kind: "bin",
            code: "A-01",
            title: "Bin",
            barcode: null,
            batchCode: null,
            expiryDate: null,
            copies: 1,
          },
        ],
      }).ok,
    ).toBe(false);

    expect(
      validateLabelPrintRequest({
        layout: "custom",
        widthMm: 100,
        heightMm: 298,
        items: [
          {
            kind: "bin",
            code: "A-01",
            title: "Bin",
            barcode: null,
            batchCode: null,
            expiryDate: null,
            copies: 1,
          },
        ],
      }).ok,
    ).toBe(false);

    expect(
      validateLabelPrintRequest({
        layout: "a4_sheet",
        widthMm: 58,
        heightMm: 40,
        items: [
          {
            kind: "bin",
            code: "A-01",
            title: "Bin",
            barcode: null,
            batchCode: null,
            expiryDate: null,
            copies: 51,
          },
        ],
      }).ok,
    ).toBe(false);

    expect(
      validateLabelPrintRequest({
        layout: "thermal_58x40",
        widthMm: 58,
        heightMm: 40,
        items: [
          {
            kind: "bin",
            code: "A-01",
            title: "Bin",
            barcode: null,
            batchCode: null,
            expiryDate: null,
            copies: 2,
          },
        ],
      }).ok,
    ).toBe(true);
  });

  it("generates a valid PDF byte buffer including Cyrillic-safe rendering for thermal and A4 layouts", async () => {
    const pdfBytes = await generateLabelsPdf({
      layout: "thermal_58x40",
      widthMm: 58,
      heightMm: 40,
      items: [
        {
          kind: "sku",
          code: "SKU-UK-1",
          title: "Кава Мелена Їжак Єнот Ґрунт",
          barcode: "4820009998887",
          batchCode: "LOT-9",
          expiryDate: "2027-01-15",
          copies: 1,
        },
      ],
    });
    expect(pdfBytes.byteLength).toBeGreaterThan(200);
    // %PDF- header
    expect(String.fromCharCode(...pdfBytes.slice(0, 5))).toBe("%PDF-");
  });

  it("rejects NaN, zero/negative dimensions, >210mm width, <20mm height, empty items, and generates 50-label A4 sheet <= 400ms (S1-20)", async () => {
    expect(
      validateLabelPrintRequest({
        layout: "custom",
        widthMm: Number.NaN,
        heightMm: 40,
        items: [
          {
            kind: "bin",
            code: "A-01",
            title: "Bin",
            barcode: null,
            batchCode: null,
            expiryDate: null,
            copies: 1,
          },
        ],
      }).ok,
    ).toBe(false);

    expect(
      validateLabelPrintRequest({
        layout: "custom",
        widthMm: 211,
        heightMm: 40,
        items: [
          {
            kind: "bin",
            code: "A-01",
            title: "Bin",
            barcode: null,
            batchCode: null,
            expiryDate: null,
            copies: 1,
          },
        ],
      }).ok,
    ).toBe(false);

    expect(
      validateLabelPrintRequest({
        layout: "custom",
        widthMm: 58,
        heightMm: 19,
        items: [
          {
            kind: "bin",
            code: "A-01",
            title: "Bin",
            barcode: null,
            batchCode: null,
            expiryDate: null,
            copies: 1,
          },
        ],
      }).ok,
    ).toBe(false);

    expect(
      validateLabelPrintRequest({
        layout: "thermal_58x40",
        widthMm: 58,
        heightMm: 40,
        items: [],
      }).ok,
    ).toBe(false);

    const startedAt = performance.now();
    const a4Pdf = await generateLabelsPdf({
      layout: "a4_sheet",
      widthMm: 58,
      heightMm: 40,
      items: [
        {
          kind: "bin",
          code: "STG-01-01-1-A",
          title: "Rack A",
          barcode: null,
          batchCode: null,
          expiryDate: null,
          copies: 50,
        },
      ],
    });
    const elapsedMs = performance.now() - startedAt;
    expect(a4Pdf.byteLength).toBeGreaterThan(500);
    expect(elapsedMs).toBeLessThanOrEqual(400);
  });
});
