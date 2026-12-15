import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const RECEIPT_EXCEPTION_REASON_CODES = [
  "damaged_in_transit",
  "expired_on_arrival",
  "batch_hold_on_arrival",
  "quality_defect",
  "packaging_damaged",
  "other",
] as const;

export type ReceiptExceptionReasonCode = (typeof RECEIPT_EXCEPTION_REASON_CODES)[number];

export const DISCREPANCY_REASON_CODES = [
  "supplier_shortage",
  "supplier_surplus",
  "damaged_in_transit",
  "quality_hold",
  "other",
] as const;

export type DiscrepancyReasonCode = (typeof DISCREPANCY_REASON_CODES)[number];

export const CLOSURE_REASON_CODES = [
  "approved_shortage",
  "approved_surplus",
  "approved_quarantine_variance",
  "supplier_claim_opened",
  "other",
] as const;

export type ClosureReasonCode = (typeof CLOSURE_REASON_CODES)[number];

export const QUARANTINE_DISPOSITION_ACTIONS = [
  "release_to_good",
  "write_off_scrap",
  "return_to_supplier",
] as const;

export type QuarantineDispositionAction = (typeof QUARANTINE_DISPOSITION_ACTIONS)[number];

export const QUARANTINE_DISPOSITION_REASON_CODES = [
  "qa_passed",
  "repackaged_ok",
  "damaged_beyond_repair",
  "expired_stock",
  "supplier_rma_approved",
  "other",
] as const;

export type QuarantineDispositionReasonCode = (typeof QUARANTINE_DISPOSITION_REASON_CODES)[number];

export interface ValidatedReasonCode<TCode extends string> {
  reasonCode: TCode;
  reasonExplanation: string | null;
}

export function validateReasonCodeSelection<TCode extends string>(input: {
  allowedCodes: readonly TCode[];
  reasonCode: string | null | undefined;
  reasonExplanation: string | null | undefined;
  field?: string;
}): Result<ValidatedReasonCode<TCode>, AppError> {
  const fieldName = input.field ?? "reasonCode";
  if (!input.reasonCode || !input.allowedCodes.includes(input.reasonCode as TCode)) {
    return err(
      createAppError("VALIDATION_ERROR", "A valid reason code is required for this operation.", {
        field: fieldName,
      }),
    );
  }

  const trimmedExplanation = input.reasonExplanation?.trim() ?? "";
  if (input.reasonCode === "other" && trimmedExplanation.length === 0) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "An explanation is required when the reason code is 'other'.",
        { field: "reasonExplanation" },
      ),
    );
  }

  return ok({
    reasonCode: input.reasonCode as TCode,
    reasonExplanation: trimmedExplanation.length > 0 ? trimmedExplanation : null,
  });
}
