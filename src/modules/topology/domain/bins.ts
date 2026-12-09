import { type AppError, ok, type Result } from "@/shared/errors";
import { validationFieldError } from "./errors";
import type { ZoneType } from "./zones";

export const STORAGE_MODES = ["static", "dynamic"] as const;
export type StorageMode = (typeof STORAGE_MODES)[number];

const SEGMENT_REGEX = /^[A-Z0-9]{1,4}$/;
const SINGLE_DIGIT_REGEX = /^[1-9]$/;

export const BIN_METRIC_LIMIT_MAXIMA = {
  maxWeightKg: 99_999_999.99,
  maxLengthCm: 999_999.99,
  maxWidthCm: 999_999.99,
  maxHeightCm: 999_999.99,
} as const;

export type BinMetricField = keyof typeof BIN_METRIC_LIMIT_MAXIMA;

export interface BinMetricLimits {
  readonly maxWeightKg: number | null;
  readonly maxLengthCm: number | null;
  readonly maxWidthCm: number | null;
  readonly maxHeightCm: number | null;
}

export function isStorageMode(candidate: string): candidate is StorageMode {
  return (STORAGE_MODES as readonly string[]).includes(candidate);
}

export function normalizeAisleOrRackSegment(
  rawValue: string,
  field: "aisle" | "rack" = "aisle",
): Result<string, AppError> {
  const trimmedUppercase = rawValue.trim().toUpperCase();
  if (!SEGMENT_REGEX.test(trimmedUppercase)) {
    return validationFieldError(
      field,
      "Segment must be 1–4 ASCII alphanumeric characters with no spaces or hyphens.",
    );
  }
  // Zero-pad single digits ("1" -> "01") so lexicographic sort matches rack progression (AC-03).
  if (SINGLE_DIGIT_REGEX.test(trimmedUppercase)) {
    return ok(`0${trimmedUppercase}`);
  }
  if (trimmedUppercase === "0") {
    return ok("00");
  }
  return ok(trimmedUppercase);
}

export function normalizeTierSegment(rawTier: number): Result<number, AppError> {
  if (!Number.isInteger(rawTier) || rawTier < 1 || rawTier > 99) {
    return validationFieldError("tier", "Tier must be a whole number between 1 and 99.");
  }
  return ok(rawTier);
}

export function normalizeSlotSegment(rawSlot: string): Result<string, AppError> {
  const trimmedUppercase = rawSlot.trim().toUpperCase();
  if (!SEGMENT_REGEX.test(trimmedUppercase)) {
    return validationFieldError(
      "slot",
      "Slot must be 1–4 ASCII alphanumeric characters with no spaces or hyphens.",
    );
  }
  return ok(trimmedUppercase);
}

export function formatCanonicalAddress(params: {
  readonly zoneCode: string;
  readonly aisle: string;
  readonly rack: string;
  readonly tier: number;
  readonly slot: string;
}): string {
  return `${params.zoneCode.trim().toUpperCase()}-${params.aisle}-${params.rack}-${params.tier}-${params.slot}`;
}

export function deriveTierLevel(tier: number): number {
  return tier;
}

export function resolveNextPickSequence(params: {
  readonly zoneType: ZoneType;
  readonly highestPickSequence: number | null;
}): number | null {
  if (params.zoneType !== "storage") {
    return null;
  }
  const base = params.highestPickSequence ?? 0;
  return base + 10;
}

export function validatePickSequence(
  rawPickSequence: number | null,
): Result<number | null, AppError> {
  if (rawPickSequence === null) {
    return ok(null);
  }
  if (!Number.isInteger(rawPickSequence) || rawPickSequence < 1) {
    return validationFieldError(
      "pickSequence",
      "Pick Sequence must be a positive whole number (>= 1) or left blank.",
    );
  }
  return ok(rawPickSequence);
}

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-8;
}

export function validateMetricLimit(
  rawValue: number | null,
  field: BinMetricField,
  maximum: number,
): Result<number | null, AppError> {
  if (rawValue === null) {
    return ok(null);
  }
  if (
    !Number.isFinite(rawValue) ||
    rawValue <= 0 ||
    rawValue > maximum ||
    !hasAtMostTwoDecimals(rawValue)
  ) {
    return validationFieldError(
      field,
      "Capacity limit must be greater than zero with up to 2 decimal places, or left blank for unlimited.",
    );
  }
  return ok(rawValue);
}

export function validateBinMetricLimits(input: BinMetricLimits): Result<BinMetricLimits, AppError> {
  const maxWeightKg = validateMetricLimit(
    input.maxWeightKg,
    "maxWeightKg",
    BIN_METRIC_LIMIT_MAXIMA.maxWeightKg,
  );
  if (!maxWeightKg.ok) return maxWeightKg;

  const maxLengthCm = validateMetricLimit(
    input.maxLengthCm,
    "maxLengthCm",
    BIN_METRIC_LIMIT_MAXIMA.maxLengthCm,
  );
  if (!maxLengthCm.ok) return maxLengthCm;

  const maxWidthCm = validateMetricLimit(
    input.maxWidthCm,
    "maxWidthCm",
    BIN_METRIC_LIMIT_MAXIMA.maxWidthCm,
  );
  if (!maxWidthCm.ok) return maxWidthCm;

  const maxHeightCm = validateMetricLimit(
    input.maxHeightCm,
    "maxHeightCm",
    BIN_METRIC_LIMIT_MAXIMA.maxHeightCm,
  );
  if (!maxHeightCm.ok) return maxHeightCm;

  return ok({
    maxWeightKg: maxWeightKg.value,
    maxLengthCm: maxLengthCm.value,
    maxWidthCm: maxWidthCm.value,
    maxHeightCm: maxHeightCm.value,
  });
}
