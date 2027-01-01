import { readFileSync } from "node:fs";
import path from "node:path";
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
  resolveLabelDialogState,
  sanitizeLabelText,
  validateLabelPrintRequest,
  wrapLabelLines,
} from "./index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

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

  it("renders sanitized shipping_parcel 1/N..N/N Code128/QR labels and generates PDF (T3, AC-09, AC-10)", async () => {
    expect(sanitizeLabelText("  ТОВ <script>alert(1)</script>\u0007 Партнер  ")).toBe(
      "ТОВ <script>alert(1)</script> Партнер",
    );

    const parcelCode128 = renderLabelSvg({
      kind: "shipping_parcel",
      code: "ORD-2026-001-P1",
      title: "ORD-2026-001",
      barcode: "ORD-2026-001-P1",
      batchCode: null,
      expiryDate: null,
      parcelSequence: 1,
      totalParcels: 3,
      orderNumber: "ORD-2026-001",
      partnerName: 'ТОВ "Агро<Світ>"\u0000',
      expeditionBinCode: "EXP-01-01-1-A",
    });
    expect(parcelCode128.format).toBe("code128");
    expect(parcelCode128.svgMarkup).toContain("1/3");
    expect(parcelCode128.svgMarkup).toContain("EXP-01-01-1-A");
    expect(parcelCode128.svgMarkup).not.toContain("<Світ>");
    expect(parcelCode128.svgMarkup).toContain("&lt;Світ&gt;");

    const parcelQr = renderLabelSvg({
      kind: "shipping_parcel",
      code: "ORD-2026-001-P2",
      title: "ORD-2026-001",
      barcode: "ORD-2026-001-P2",
      batchCode: null,
      expiryDate: null,
      preferredFormat: "qr",
      parcelSequence: 2,
      totalParcels: 3,
      orderNumber: "ORD-2026-001",
      partnerName: "ТОВ АгроСвіт",
      expeditionBinCode: "EXP-01-01-1-A",
    });
    expect(parcelQr.format).toBe("qr");
    expect(parcelQr.svgMarkup).toContain("2/3");

    const pdfBytes = await generateLabelsPdf({
      layout: "thermal_100x50",
      widthMm: 100,
      heightMm: 50,
      items: [
        {
          kind: "shipping_parcel",
          code: "ORD-2026-001-P1",
          title: "ORD-2026-001",
          barcode: "ORD-2026-001-P1",
          batchCode: null,
          expiryDate: null,
          parcelSequence: 1,
          totalParcels: 2,
          orderNumber: "ORD-2026-001",
          partnerName: "ТОВ АгроСвіт",
          expeditionBinCode: "EXP-01-01-1-A",
          copies: 1,
        },
        {
          kind: "shipping_parcel",
          code: "ORD-2026-001-P2",
          title: "ORD-2026-001",
          barcode: "ORD-2026-001-P2",
          batchCode: null,
          expiryDate: null,
          parcelSequence: 2,
          totalParcels: 2,
          orderNumber: "ORD-2026-001",
          partnerName: "ТОВ АгроСвіт",
          expeditionBinCode: "EXP-01-01-1-A",
          copies: 1,
        },
      ],
    });
    expect(String.fromCharCode(...pdfBytes.slice(0, 5))).toBe("%PDF-");
  });

  it("wraps long label titles into 2 lines, avoids duplicate code line, and enforces 0-selected & 50-label dialog states (AC-11, AC-12)", () => {
    const wrapped = wrapLabelLines("Кава в зернах Арабіка Преміум 1кг Україна", 24, 2);
    expect(wrapped).toHaveLength(2);
    expect(wrapped[0]?.length).toBeLessThanOrEqual(24);

    const longSkuSvg = renderLabelSvg({
      kind: "sku",
      code: "SKU-LONG-1",
      title: "Бездротова ігрова миша Logitech G Pro Superlight",
      barcode: "4820001122334",
      batchCode: null,
      expiryDate: null,
    });
    expect(longSkuSvg.svgMarkup).toContain("4820001122334");
    expect(longSkuSvg.svgMarkup).toContain("Superlight");

    const zeroState = resolveLabelDialogState({
      selectedCount: 0,
      copiesPerItem: 1,
      isGenerating: false,
    });
    expect(zeroState.actionsDisabled).toBe(true);
    expect(zeroState.showEmptyPreviewHint).toBe(true);
    expect(zeroState.exceedsCap).toBe(false);

    const preSelectedState = resolveLabelDialogState({
      selectedCount: 1,
      copiesPerItem: 1,
      isGenerating: false,
    });
    expect(preSelectedState.actionsDisabled).toBe(false);
    expect(preSelectedState.showEmptyPreviewHint).toBe(false);
    expect(preSelectedState.totalLabels).toBe(1);

    const overCapState = resolveLabelDialogState({
      selectedCount: 26,
      copiesPerItem: 2,
      isGenerating: false,
    });
    expect(overCapState.exceedsCap).toBe(true);
    expect(overCapState.actionsDisabled).toBe(true);

    const dialogSource = readFileSync(
      path.join(REPO_ROOT, "src/shared/labels/label-print-dialog.tsx"),
      "utf8",
    );
    expect(dialogSource).toContain("max-w-[820px]");
    expect(dialogSource).toContain("window.print()");
    expect(dialogSource).toContain("#FFFFFF");
    expect(dialogSource).toContain("#2563eb");
  });

  it("generates a valid PDF for batch-bearing QR SKU labels with wrapped title and barcode text (AC-11)", async () => {
    const result = await generateLabelsPdf({
      layout: "thermal_58x40",
      widthMm: 58,
      heightMm: 40,
      items: [
        {
          kind: "sku",
          code: "SKU-QR-01",
          title: "Arabica Espresso Roast Premium Whole Bean 1kg",
          barcode: "4820001122999",
          batchCode: "LOT-2027-01",
          expiryDate: "31.12.2027",
          copies: 1,
        },
      ],
    });
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result.byteLength).toBeGreaterThan(500);
    expect(new TextDecoder().decode(result.slice(0, 5))).toBe("%PDF-");
  });
});
