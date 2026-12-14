import { type AppError, ok, type Result } from "@/shared/errors";
import { CATALOG_ERROR_REASONS, validationFieldError } from "./errors";

const SKU_OR_PARTNER_CODE_PATTERN = /^[A-Z0-9_-]{1,40}$/;
const BATCH_NUMBER_PATTERN = /^[A-Z0-9._/-]{1,64}$/;
const BARCODE_PRINTABLE_ASCII_PATTERN = /^[!-~]{1,64}$/;
const BIN_CANONICAL_ADDRESS_SYNTAX_PATTERN =
  /^[A-Z0-9]{2,8}-[A-Z0-9]{1,4}-[A-Z0-9]{1,4}-(?:[1-9][0-9]?)-[A-Z0-9]{1,4}$/;
const POSITIVE_TWO_DECIMAL_PATTERN = /^\d+(?:\.\d{1,2})?$/;
const WORK_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function matchesBinAddressSyntax(normalizedBarcode: string): boolean {
  return BIN_CANONICAL_ADDRESS_SYNTAX_PATTERN.test(normalizedBarcode);
}

export function normalizeSkuCode(rawCode: string): Result<string, AppError> {
  const normalized = rawCode.trim().toUpperCase();
  if (!SKU_OR_PARTNER_CODE_PATTERN.test(normalized)) {
    return validationFieldError(
      "sku_code",
      "SKU code must be 1 to 40 uppercase ASCII letters, digits, hyphens, or underscores.",
    );
  }
  return ok(normalized);
}

export function normalizePartnerCode(rawCode: string): Result<string, AppError> {
  const normalized = rawCode.trim().toUpperCase();
  if (!SKU_OR_PARTNER_CODE_PATTERN.test(normalized)) {
    return validationFieldError(
      "partner_code",
      "Partner code must be 1 to 40 uppercase ASCII letters, digits, hyphens, or underscores.",
    );
  }
  return ok(normalized);
}

export function normalizeBatchNumber(rawBatchNumber: string): Result<string, AppError> {
  const normalized = rawBatchNumber.trim().toUpperCase();
  if (!BATCH_NUMBER_PATTERN.test(normalized)) {
    return validationFieldError(
      "batch_number",
      "Batch number must be 1 to 64 uppercase ASCII characters (letters, digits, dot, underscore, slash, hyphen) with no spaces.",
    );
  }
  return ok(normalized);
}

export function normalizeCatalogBarcode(
  rawBarcode: string | null | undefined,
): Result<string | null, AppError> {
  if (rawBarcode === null || rawBarcode === undefined) {
    return ok(null);
  }

  const trimmed = rawBarcode.trim();
  if (trimmed.length === 0) {
    return ok(null);
  }

  // Preserves leading zeros while normalizing ASCII casing and rejecting internal whitespace.
  const normalized = trimmed.toUpperCase();
  if (!BARCODE_PRINTABLE_ASCII_PATTERN.test(normalized)) {
    return validationFieldError(
      "barcode",
      "Barcode must be 1 to 64 printable ASCII characters without internal whitespace.",
    );
  }

  if (matchesBinAddressSyntax(normalized)) {
    return validationFieldError(
      "barcode",
      "Barcode cannot match a 5-segment Bin canonical address format.",
      CATALOG_ERROR_REASONS.BARCODE_BIN_COLLISION,
    );
  }

  return ok(normalized);
}

export function normalizeCatalogSearchBarcode(rawSearch: string): string {
  return rawSearch.trim().toUpperCase();
}

export function normalizeDisplayName(
  rawName: string,
  options: { readonly field: string; readonly maxLength: number; readonly label: string },
): Result<string, AppError> {
  const trimmed = rawName.trim();
  if (trimmed.length === 0 || trimmed.length > options.maxLength) {
    return validationFieldError(
      options.field,
      `${options.label} must be 1 to ${options.maxLength} characters.`,
    );
  }
  return ok(trimmed);
}

export function normalizeOptionalText(
  rawValue: string | null | undefined,
  options: { readonly field: string; readonly maxLength: number; readonly label: string },
): Result<string | null, AppError> {
  if (rawValue === null || rawValue === undefined) {
    return ok(null);
  }
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return ok(null);
  }
  if (trimmed.length > options.maxLength) {
    return validationFieldError(
      options.field,
      `${options.label} must not exceed ${options.maxLength} characters.`,
    );
  }
  return ok(trimmed);
}

export function normalizeOptionalMetric(
  rawMetric: string | number | null | undefined,
  field: string,
  label: string,
  maxIntegerDigits = 8,
): Result<string | null, AppError> {
  if (rawMetric === null || rawMetric === undefined) {
    return ok(null);
  }
  const normalized = String(rawMetric).trim();
  if (normalized.length === 0) {
    return ok(null);
  }
  if (!POSITIVE_TWO_DECIMAL_PATTERN.test(normalized)) {
    return validationFieldError(
      field,
      `${label} must be a positive number with at most 2 decimal places.`,
    );
  }
  const numericValue = Number(normalized);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return validationFieldError(field, `${label} must be greater than zero.`);
  }
  const integerPart = normalized.split(".")[0] ?? "";
  if (integerPart.length > maxIntegerDigits) {
    return validationFieldError(field, `${label} exceeds maximum supported magnitude.`);
  }
  return ok(numericValue.toFixed(2));
}

export function normalizeOptionalWorkEmail(
  rawEmail: string | null | undefined,
): Result<string | null, AppError> {
  if (rawEmail === null || rawEmail === undefined) {
    return ok(null);
  }
  const trimmed = rawEmail.trim();
  if (trimmed.length === 0) {
    return ok(null);
  }
  if (trimmed.length < 3 || trimmed.length > 255 || !WORK_EMAIL_PATTERN.test(trimmed)) {
    return validationFieldError("work_email", "Work email must be a valid email address.");
  }
  return ok(trimmed);
}

export function normalizeOptionalIsoDate(
  rawDate: string | null | undefined,
  field: string,
  label: string,
): Result<string | null, AppError> {
  if (rawDate === null || rawDate === undefined) {
    return ok(null);
  }
  const trimmed = rawDate.trim();
  if (trimmed.length === 0) {
    return ok(null);
  }
  if (!ISO_DATE_PATTERN.test(trimmed)) {
    return validationFieldError(field, `${label} must be in YYYY-MM-DD format.`);
  }
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    return validationFieldError(field, `${label} is not a valid calendar date.`);
  }
  return ok(trimmed);
}
