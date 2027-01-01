import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from "pdf-lib";
import {
  type LabelItemInput,
  type LabelPrintRequest,
  renderLabelSvg,
  sanitizeLabelText,
  validateLabelPrintRequest,
  wrapLabelLines,
} from "./barcode-svg";

const MM_TO_POINTS = 72 / 25.4;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

const UKRAINIAN_TO_LATIN: Record<string, string> = {
  А: "A",
  Б: "B",
  В: "V",
  Г: "H",
  Ґ: "G",
  Д: "D",
  Е: "E",
  Є: "Ye",
  Ж: "Zh",
  З: "Z",
  И: "Y",
  І: "I",
  Ї: "Yi",
  Й: "Y",
  К: "K",
  Л: "L",
  М: "M",
  Н: "N",
  О: "O",
  П: "P",
  Р: "R",
  С: "S",
  Т: "T",
  У: "U",
  Ф: "F",
  Х: "Kh",
  Ц: "Ts",
  Ч: "Ch",
  Ш: "Sh",
  Щ: "Shch",
  Ь: "",
  Ю: "Yu",
  Я: "Ya",
  а: "a",
  б: "b",
  в: "v",
  г: "h",
  ґ: "g",
  д: "d",
  е: "e",
  є: "ie",
  ж: "zh",
  з: "z",
  и: "y",
  і: "i",
  ї: "i",
  й: "i",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ь: "",
  ю: "iu",
  я: "ia",
};

function toWinAnsiSafeText(value: string, maxLength: number): string {
  let mapped = "";
  for (const ch of value.trim()) {
    const replacement = UKRAINIAN_TO_LATIN[ch];
    if (replacement !== undefined) {
      mapped += replacement;
    } else if (ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 126) {
      mapped += ch;
    } else if (ch === "·") {
      mapped += " - ";
    }
  }
  const normalized = mapped.trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(1, maxLength - 3))}...`;
}

function expandCopies(items: readonly LabelItemInput[]): LabelItemInput[] {
  const expanded: LabelItemInput[] = [];
  for (const item of items) {
    for (let copy = 0; copy < item.copies; copy += 1) {
      expanded.push(item);
    }
  }
  return expanded;
}

function hasNonWinAnsi(value: string): boolean {
  for (const ch of value) {
    if (ch.charCodeAt(0) > 126 && ch !== "·") {
      return true;
    }
  }
  return false;
}

async function drawTextLineInBox(input: {
  readonly pdfDoc: PDFDocument;
  readonly page: PDFPage;
  readonly text: string;
  readonly maxLength: number;
  readonly xPt: number;
  readonly yPt: number;
  readonly maxWidthPt: number;
  readonly fontSizePt: number;
  readonly font: PDFFont;
  readonly bold?: boolean;
  readonly colorRgb: [number, number, number];
}): Promise<void> {
  const clipped =
    input.text.trim().length <= input.maxLength
      ? input.text.trim()
      : `${input.text.trim().slice(0, Math.max(1, input.maxLength - 3))}...`;

  if (typeof document !== "undefined" && hasNonWinAnsi(clipped)) {
    const canvas = document.createElement("canvas");
    const scale = 3;
    const widthPx = Math.max(32, Math.ceil(input.maxWidthPt * scale));
    const heightPx = Math.max(16, Math.ceil((input.fontSizePt + 4) * scale));
    canvas.width = widthPx;
    canvas.height = heightPx;
    const context = canvas.getContext("2d");
    if (context && typeof context.fillText === "function") {
      context.clearRect(0, 0, widthPx, heightPx);
      const r = Math.round(input.colorRgb[0] * 255);
      const g = Math.round(input.colorRgb[1] * 255);
      const b = Math.round(input.colorRgb[2] * 255);
      context.fillStyle = `rgb(${r}, ${g}, ${b})`;
      context.font = `${input.bold ? "700 " : ""}${Math.round(input.fontSizePt * scale)}px sans-serif`;
      context.textBaseline = "middle";
      context.fillText(clipped, 0, heightPx / 2, widthPx);
      const dataUrl = canvas.toDataURL("image/png");
      const base64 = dataUrl.split(",")[1] ?? "";
      if (base64.length > 0) {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let idx = 0; idx < binary.length; idx += 1) {
          bytes[idx] = binary.charCodeAt(idx);
        }
        const pngImage = await input.pdfDoc.embedPng(bytes);
        input.page.drawImage(pngImage, {
          x: input.xPt,
          y: input.yPt - 2,
          width: widthPx / scale,
          height: heightPx / scale,
        });
        return;
      }
    }
  }

  input.page.drawText(toWinAnsiSafeText(clipped, input.maxLength), {
    x: input.xPt,
    y: input.yPt,
    size: input.fontSizePt,
    font: input.font,
    color: rgb(input.colorRgb[0], input.colorRgb[1], input.colorRgb[2]),
  });
}

async function drawLabelInBox(input: {
  pdfDoc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  boldFont: PDFFont;
  item: LabelItemInput;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
}): Promise<void> {
  const { page, font, boldFont, item, xPt, yPt, widthPt, heightPt } = input;
  const matrix = renderLabelSvg(item);
  const pad = Math.min(8, widthPt * 0.06, heightPt * 0.08);
  const innerW = Math.max(10, widthPt - pad * 2);
  const innerH = Math.max(10, heightPt - pad * 2);

  page.drawRectangle({
    x: xPt,
    y: yPt,
    width: widthPt,
    height: heightPt,
    borderWidth: 0.4,
    borderColor: rgb(0.82, 0.84, 0.88),
  });

  const primaryText =
    item.kind === "shipping_parcel" &&
    item.parcelSequence !== undefined &&
    item.totalParcels !== undefined
      ? sanitizeLabelText(
          `${item.orderNumber ?? item.title} · ${item.parcelSequence}/${item.totalParcels}`,
        )
      : sanitizeLabelText(item.code);
  const secondaryText =
    item.kind === "shipping_parcel"
      ? sanitizeLabelText(
          [item.partnerName ?? "", item.expeditionBinCode ?? ""].filter(Boolean).join(" · "),
        )
      : sanitizeLabelText(item.title);

  if (matrix.format === "qr" && matrix.qrSize && matrix.qrModules) {
    const qrSide = Math.min(innerH * 0.85, innerW * 0.42);
    const cell = qrSide / matrix.qrSize;
    const qrOriginX = xPt + pad;
    const qrOriginY = yPt + (heightPt - qrSide) / 2;

    for (let row = 0; row < matrix.qrSize; row += 1) {
      for (let col = 0; col < matrix.qrSize; col += 1) {
        if (matrix.qrModules[row * matrix.qrSize + col]) {
          page.drawRectangle({
            x: qrOriginX + col * cell,
            y: qrOriginY + (matrix.qrSize - 1 - row) * cell,
            width: cell,
            height: cell,
            color: rgb(0.05, 0.05, 0.05),
          });
        }
      }
    }

    const textX = qrOriginX + qrSide + 6;
    const textMaxWidthPt = Math.max(24, xPt + widthPt - pad - textX);
    const isDuplicateSecondary =
      secondaryText.toLowerCase() === primaryText.toLowerCase() || secondaryText.length === 0;
    const secondaryLines = isDuplicateSecondary ? [] : wrapLabelLines(secondaryText, 24, 2);

    await drawTextLineInBox({
      pdfDoc: input.pdfDoc,
      page,
      text: primaryText,
      maxLength: 26,
      xPt: textX,
      yPt: yPt + heightPt - pad - 10,
      maxWidthPt: textMaxWidthPt,
      fontSizePt: 8,
      font: boldFont,
      bold: true,
      colorRgb: [0.06, 0.06, 0.06],
    });
    for (let lineIdx = 0; lineIdx < secondaryLines.length; lineIdx += 1) {
      await drawTextLineInBox({
        pdfDoc: input.pdfDoc,
        page,
        text: secondaryLines[lineIdx] ?? "",
        maxLength: 28,
        xPt: textX,
        yPt: yPt + heightPt - pad - 20 - lineIdx * 8.5,
        maxWidthPt: textMaxWidthPt,
        fontSizePt: 6.5,
        font,
        colorRgb: [0.25, 0.25, 0.25],
      });
    }
    const metaStartY = yPt + heightPt - pad - 20 - secondaryLines.length * 8.5 - 3;
    const humanReadableBarcode =
      item.kind === "shipping_parcel" ? matrix.encodedValue : item.barcode?.trim() || item.code;
    await drawTextLineInBox({
      pdfDoc: input.pdfDoc,
      page,
      text: humanReadableBarcode,
      maxLength: 28,
      xPt: textX,
      yPt: metaStartY,
      maxWidthPt: textMaxWidthPt,
      fontSizePt: 6,
      font,
      colorRgb: [0.3, 0.3, 0.3],
    });
    if (item.kind !== "shipping_parcel" && item.batchCode) {
      await drawTextLineInBox({
        pdfDoc: input.pdfDoc,
        page,
        text: item.expiryDate ? `${item.batchCode} | ${item.expiryDate}` : item.batchCode,
        maxLength: 26,
        xPt: textX,
        yPt: Math.max(yPt + pad + 2, metaStartY - 8.5),
        maxWidthPt: textMaxWidthPt,
        fontSizePt: 6,
        font,
        colorRgb: [0.35, 0.35, 0.35],
      });
    }
    return;
  }

  const isDuplicateSecondary =
    secondaryText.toLowerCase() === primaryText.toLowerCase() || secondaryText.length === 0;
  const secondaryLines = isDuplicateSecondary ? [] : wrapLabelLines(secondaryText, 34, 2);

  await drawTextLineInBox({
    pdfDoc: input.pdfDoc,
    page,
    text: primaryText,
    maxLength: 28,
    xPt: xPt + pad,
    yPt: yPt + heightPt - pad - 9,
    maxWidthPt: innerW,
    fontSizePt: 8,
    font: boldFont,
    bold: true,
    colorRgb: [0.06, 0.06, 0.06],
  });
  for (let lineIdx = 0; lineIdx < secondaryLines.length; lineIdx += 1) {
    const line = secondaryLines[lineIdx];
    if (!line) {
      continue;
    }
    await drawTextLineInBox({
      pdfDoc: input.pdfDoc,
      page,
      text: line,
      maxLength: 36,
      xPt: xPt + pad,
      yPt: yPt + heightPt - pad - 18 - lineIdx * 8,
      maxWidthPt: innerW,
      fontSizePt: 6.5,
      font,
      colorRgb: [0.25, 0.25, 0.25],
    });
  }

  const bits = matrix.code128Bits ?? "1101001000011";
  const barWidth = innerW / (bits.length + 12);
  const barcodeStartX = xPt + pad + 6 * barWidth;
  const barHeight = Math.max(10, innerH * (secondaryLines.length > 1 ? 0.36 : 0.44));
  const barY = yPt + pad + 10;

  for (let index = 0; index < bits.length; index += 1) {
    if (bits[index] === "1") {
      page.drawRectangle({
        x: barcodeStartX + index * barWidth,
        y: barY,
        width: barWidth,
        height: barHeight,
        color: rgb(0.05, 0.05, 0.05),
      });
    }
  }

  page.drawText(toWinAnsiSafeText(matrix.encodedValue, 28), {
    x: xPt + pad,
    y: yPt + pad + 1,
    size: 6,
    font,
    color: rgb(0.1, 0.1, 0.1),
  });
}

export async function generateLabelsPdf(request: LabelPrintRequest): Promise<Uint8Array> {
  const validated = validateLabelPrintRequest(request);
  if (!validated.ok) {
    throw new Error(validated.error.message);
  }

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const expanded = expandCopies(request.items);

  if (request.layout === "a4_sheet") {
    const a4W = A4_WIDTH_MM * MM_TO_POINTS;
    const a4H = A4_HEIGHT_MM * MM_TO_POINTS;
    const marginPt = 10 * MM_TO_POINTS;
    const gapPt = 4 * MM_TO_POINTS;
    const cellW = request.widthMm * MM_TO_POINTS;
    const cellH = request.heightMm * MM_TO_POINTS;
    const cols = Math.max(1, Math.floor((a4W - marginPt * 2 + gapPt) / (cellW + gapPt)));
    const rows = Math.max(1, Math.floor((a4H - marginPt * 2 + gapPt) / (cellH + gapPt)));
    const perPage = cols * rows;

    let page = pdfDoc.addPage([a4W, a4H]);
    for (let index = 0; index < expanded.length; index += 1) {
      const item = expanded[index];
      if (!item) {
        continue;
      }
      if (index > 0 && index % perPage === 0) {
        page = pdfDoc.addPage([a4W, a4H]);
      }
      const slot = index % perPage;
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const xPt = marginPt + col * (cellW + gapPt);
      const yPt = a4H - marginPt - (row + 1) * cellH - row * gapPt;
      await drawLabelInBox({
        pdfDoc,
        page,
        font,
        boldFont,
        item,
        xPt,
        yPt,
        widthPt: cellW,
        heightPt: cellH,
      });
    }
    return pdfDoc.save();
  }

  const pageW = request.widthMm * MM_TO_POINTS;
  const pageH = request.heightMm * MM_TO_POINTS;
  for (const item of expanded) {
    const page = pdfDoc.addPage([pageW, pageH]);
    await drawLabelInBox({
      pdfDoc,
      page,
      font,
      boldFont,
      item,
      xPt: 0,
      yPt: 0,
      widthPt: pageW,
      heightPt: pageH,
    });
  }

  return pdfDoc.save();
}
