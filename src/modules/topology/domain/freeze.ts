import { type AppError, ok, type Result } from "@/shared/errors";
import { validationFieldError } from "./errors";

export const FREEZE_ACTIONS = ["freeze", "unblock"] as const;
export type FreezeAction = (typeof FREEZE_ACTIONS)[number];

/**
 * Manual Soft Freeze Reason Codes selectable by a Supervisor (AC-10, ADR-0006).
 * `short_pick_discrepancy` is intentionally excluded here and reserved strictly
 * for the isolated internal automatic freeze facade.
 */
export const MANUAL_FREEZE_REASON_CODES = [
  "damaged_rack_safety_hazard",
  "quality_contamination_hold",
  "inventory_discrepancy_cycle_count",
  "blocked_access_maintenance",
  "other",
] as const;

export type ManualFreezeReasonCode = (typeof MANUAL_FREEZE_REASON_CODES)[number];

export const AUTOMATIC_FREEZE_REASON_CODE = "short_pick_discrepancy" as const;
export type AutomaticFreezeReasonCode = typeof AUTOMATIC_FREEZE_REASON_CODE;

export const FREEZE_REASON_CODES = [
  "damaged_rack_safety_hazard",
  "quality_contamination_hold",
  "inventory_discrepancy_cycle_count",
  "blocked_access_maintenance",
  "short_pick_discrepancy",
  "other",
] as const;

export type FreezeReasonCode = (typeof FREEZE_REASON_CODES)[number];

export const UNBLOCK_REASON_CODES = [
  "issue_resolved_repaired",
  "count_audit_verified",
  "freeze_placed_in_error",
  "cycle_count_cancelled",
  "other",
] as const;

export type UnblockReasonCode = (typeof UNBLOCK_REASON_CODES)[number];

export type BinFreezeEventReasonCode = FreezeReasonCode | UnblockReasonCode;

const MAX_FREEZE_NOTE_LENGTH = 500;

export function isManualFreezeReasonCode(candidate: string): candidate is ManualFreezeReasonCode {
  return (MANUAL_FREEZE_REASON_CODES as readonly string[]).includes(candidate);
}

export function isUnblockReasonCode(candidate: string): candidate is UnblockReasonCode {
  return (UNBLOCK_REASON_CODES as readonly string[]).includes(candidate);
}

export function validateFreezeNote(
  reasonCode: BinFreezeEventReasonCode,
  rawNote: string | null | undefined,
): Result<string | null, AppError> {
  const trimmed = rawNote === undefined || rawNote === null ? "" : rawNote.trim();
  if (reasonCode === "other" && trimmed.length === 0) {
    return validationFieldError(
      "note",
      "An explanation is required when selecting Reason Code 'Other'.",
    );
  }
  if (trimmed.length > MAX_FREEZE_NOTE_LENGTH) {
    return validationFieldError(
      "note",
      `Note must not exceed ${MAX_FREEZE_NOTE_LENGTH} characters.`,
    );
  }
  return ok(trimmed.length === 0 ? null : trimmed);
}

export function validateManualFreezeInput(input: {
  readonly reasonCode: string;
  readonly note?: string | null;
}): Result<
  { readonly reasonCode: ManualFreezeReasonCode; readonly note: string | null },
  AppError
> {
  if (!isManualFreezeReasonCode(input.reasonCode)) {
    return validationFieldError("reasonCode", "Choose a valid manual Soft Freeze Reason Code.");
  }
  const noteResult = validateFreezeNote(input.reasonCode, input.note);
  if (!noteResult.ok) return noteResult;

  return ok({
    reasonCode: input.reasonCode,
    note: noteResult.value,
  });
}

export function validateUnblockInput(input: {
  readonly reasonCode: string;
  readonly note?: string | null;
}): Result<{ readonly reasonCode: UnblockReasonCode; readonly note: string | null }, AppError> {
  if (!isUnblockReasonCode(input.reasonCode)) {
    return validationFieldError("reasonCode", "Choose a valid Unblock Reason Code.");
  }
  const noteResult = validateFreezeNote(input.reasonCode, input.note);
  if (!noteResult.ok) return noteResult;

  return ok({
    reasonCode: input.reasonCode,
    note: noteResult.value,
  });
}
