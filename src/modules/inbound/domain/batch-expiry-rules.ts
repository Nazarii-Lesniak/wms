import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export type ReceivingQualityStatus = "good" | "defect" | "quarantine";
export type AutoQuarantinedReason = "expired_batch" | "batch_hold";

export interface ExistingBatchSnapshot {
  expiryDate: string | null;
  isHeld: boolean;
}

export interface BatchReceivingEvaluationInput {
  isBatchTracked: boolean;
  isExpiryTracked: boolean;
  batchCode: string | null;
  expiryDate: string | null;
  requestedQualityStatus: ReceivingQualityStatus;
  warehouseTimezone: string;
  now?: Date;
  existingBatch: ExistingBatchSnapshot | null;
}

export interface BatchReceivingEvaluationOutput {
  normalizedBatchCode: string | null;
  normalizedExpiryDate: string | null;
  effectiveQualityStatus: ReceivingQualityStatus;
  autoQuarantinedReason: AutoQuarantinedReason | null;
  requiresQuarantineZone: boolean;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function resolveWarehouseLocalDate(
  warehouseTimezone: string,
  now: Date = new Date(),
): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: warehouseTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function evaluateBatchForReceiving(
  input: BatchReceivingEvaluationInput,
): Result<BatchReceivingEvaluationOutput, AppError> {
  const trimmedBatchCode = input.batchCode?.trim() ?? "";
  const hasBatchCode = trimmedBatchCode.length > 0;
  const trimmedExpiry = input.expiryDate?.trim() ?? "";
  const hasExpiryDate = trimmedExpiry.length > 0;

  if (!input.isBatchTracked && !input.isExpiryTracked) {
    if (hasBatchCode || hasExpiryDate) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Batch and expiry fields are not allowed for an untracked SKU.",
          { field: hasBatchCode ? "batchCode" : "expiryDate" },
        ),
      );
    }

    return ok({
      normalizedBatchCode: null,
      normalizedExpiryDate: null,
      effectiveQualityStatus: input.requestedQualityStatus,
      autoQuarantinedReason: null,
      requiresQuarantineZone: input.requestedQualityStatus !== "good",
    });
  }

  if (input.isBatchTracked && !hasBatchCode) {
    return err(
      createAppError("VALIDATION_ERROR", "Batch code is required for a batch-tracked SKU.", {
        field: "batchCode",
      }),
    );
  }

  if (input.isExpiryTracked && !hasExpiryDate) {
    return err(
      createAppError("VALIDATION_ERROR", "Expiry date is required for an expiry-tracked SKU.", {
        field: "expiryDate",
      }),
    );
  }

  if (!input.isBatchTracked && hasExpiryDate) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "Expiry date cannot be supplied when the SKU is not batch-tracked.",
        { field: "expiryDate" },
      ),
    );
  }

  if (hasExpiryDate && !isValidIsoCalendarDate(trimmedExpiry)) {
    return err(
      createAppError("VALIDATION_ERROR", "Expiry date must be a valid YYYY-MM-DD calendar date.", {
        field: "expiryDate",
      }),
    );
  }

  const normalizedBatchCode = hasBatchCode ? trimmedBatchCode : null;
  const normalizedExpiryDate = hasExpiryDate ? trimmedExpiry : null;

  if (input.existingBatch !== null) {
    const existingExpiry = input.existingBatch.expiryDate ?? null;
    if (existingExpiry !== normalizedExpiryDate) {
      return err(
        createAppError(
          "CONFLICT",
          "Existing batch already exists in this warehouse with a different expiry date.",
          {
            field: "expiryDate",
            existingExpiryDate: existingExpiry,
            submittedExpiryDate: normalizedExpiryDate,
          },
        ),
      );
    }
  }

  let effectiveQualityStatus: ReceivingQualityStatus = input.requestedQualityStatus;
  let autoQuarantinedReason: AutoQuarantinedReason | null = null;

  if (input.existingBatch?.isHeld) {
    effectiveQualityStatus = "quarantine";
    autoQuarantinedReason = "batch_hold";
  } else if (normalizedExpiryDate !== null) {
    const warehouseToday = resolveWarehouseLocalDate(input.warehouseTimezone, input.now);
    if (normalizedExpiryDate < warehouseToday) {
      effectiveQualityStatus = "quarantine";
      autoQuarantinedReason = "expired_batch";
    }
  }

  return ok({
    normalizedBatchCode,
    normalizedExpiryDate,
    effectiveQualityStatus,
    autoQuarantinedReason,
    requiresQuarantineZone: effectiveQualityStatus !== "good",
  });
}
