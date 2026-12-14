import { type AppError, ok, type Result } from "@/shared/errors";
import { CATALOG_ERROR_REASONS, validationFieldError } from "./errors";

export const BASE_UOM_VALUES = [
  "piece",
  "gram",
  "kilogram",
  "milliliter",
  "liter",
  "centimeter",
  "meter",
  "pair",
  "set",
] as const;

export type BaseUom = (typeof BASE_UOM_VALUES)[number];

export const BATCH_HOLD_REASON_CODES = [
  "quality_contamination_hold",
  "supplier_recall",
  "damaged_compromised_lot",
  "expired_near_expiry_hold",
  "other",
] as const;

export type BatchHoldReasonCode = (typeof BATCH_HOLD_REASON_CODES)[number];

export const BATCH_RELEASE_REASON_CODES = [
  "issue_resolved_cleared",
  "reinspection_passed",
  "hold_placed_in_error",
  "other",
] as const;

export type BatchReleaseReasonCode = (typeof BATCH_RELEASE_REASON_CODES)[number];

export const PARTNER_ROLE_TYPES = ["supplier", "customer", "both"] as const;

export type PartnerRoleType = (typeof PARTNER_ROLE_TYPES)[number];

export function validateBaseUom(rawValue: string): Result<BaseUom, AppError> {
  if ((BASE_UOM_VALUES as readonly string[]).includes(rawValue)) {
    return ok(rawValue as BaseUom);
  }
  return validationFieldError("base_uom", "Base UoM must be one of the supported catalog units.");
}

export function validatePartnerRoleType(rawValue: string): Result<PartnerRoleType, AppError> {
  if ((PARTNER_ROLE_TYPES as readonly string[]).includes(rawValue)) {
    return ok(rawValue as PartnerRoleType);
  }
  return validationFieldError(
    "role_type",
    "Partner role type must be supplier, customer, or both.",
  );
}

export function validatePackagingMultiplier(rawMultiplier: number): Result<number, AppError> {
  if (!Number.isInteger(rawMultiplier) || rawMultiplier < 2) {
    return validationFieldError(
      "base_uom_multiplier",
      "Packaging multiplier must be an integer greater than or equal to 2.",
    );
  }
  return ok(rawMultiplier);
}

export function validateSkuExpiryPolicy(
  trackBatches: boolean,
  requiresExpiry: boolean,
): Result<void, AppError> {
  if (requiresExpiry && !trackBatches) {
    return validationFieldError(
      "requires_expiry",
      "Expiry tracking requires batch tracking to be enabled on the SKU.",
    );
  }
  return ok(undefined);
}

export function validateBatchDateOrder(
  manufacturedDate: string | null,
  expiryDate: string | null,
): Result<void, AppError> {
  if (manufacturedDate && expiryDate && expiryDate < manufacturedDate) {
    return validationFieldError(
      "expiry_date",
      "Expiry date cannot be earlier than manufacturing date.",
    );
  }
  return ok(undefined);
}

export function validateBatchHoldReasonCode(
  action: "hold" | "release",
  rawReasonCode: string,
): Result<BatchHoldReasonCode | BatchReleaseReasonCode, AppError> {
  const allowed: readonly string[] =
    action === "hold" ? BATCH_HOLD_REASON_CODES : BATCH_RELEASE_REASON_CODES;
  if (!allowed.includes(rawReasonCode)) {
    return validationFieldError(
      "reason_code",
      action === "hold"
        ? "Select a valid Batch Hold reason code."
        : "Select a valid Batch release reason code.",
    );
  }
  return ok(rawReasonCode as BatchHoldReasonCode | BatchReleaseReasonCode);
}

export function validateBatchHoldReasonNote(
  reasonCode: string,
  rawNote: string | null | undefined,
): Result<string | null, AppError> {
  const trimmed = rawNote?.trim() ?? "";
  if (trimmed.length > 500) {
    return validationFieldError("note", "Explanation must not exceed 500 characters.");
  }
  if (reasonCode === "other" && trimmed.length === 0) {
    return validationFieldError(
      "note",
      "Explanation is required when Other is selected.",
      CATALOG_ERROR_REASONS.OTHER_REASON_NOTE_REQUIRED,
    );
  }
  return ok(trimmed.length > 0 ? trimmed : null);
}

export function isPartnerRoleCompatibleWithUsage(params: {
  readonly newRoleType: PartnerRoleType;
  readonly hasInboundAsnReferences: boolean;
  readonly hasOutboundOrderReferences: boolean;
}): boolean {
  const allowsSupplier = params.newRoleType === "supplier" || params.newRoleType === "both";
  const allowsCustomer = params.newRoleType === "customer" || params.newRoleType === "both";

  if (params.hasInboundAsnReferences && !allowsSupplier) {
    return false;
  }
  if (params.hasOutboundOrderReferences && !allowsCustomer) {
    return false;
  }
  return true;
}
