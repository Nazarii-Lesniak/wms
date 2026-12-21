import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const INVENTORY_WRITE_RATE_LIMIT_MAX_ATTEMPTS = 60;
export const INVENTORY_WRITE_RATE_LIMIT_WINDOW_SECONDS = 60;
export const INVENTORY_CURSOR_DEFAULT_LIMIT = 50;
export const INVENTORY_CURSOR_MAX_LIMIT = 100;

export const QUALITY_STATUSES = ["good", "defect", "quarantine"] as const;
export type QualityStatus = (typeof QUALITY_STATUSES)[number];

export const QUANT_LOCATION_TYPES = ["bin", "cart_user"] as const;
export type QuantLocationType = (typeof QUANT_LOCATION_TYPES)[number];

export const LEDGER_LOCATION_TYPES = [
  "bin",
  "cart_user",
  "external_supplier",
  "shipped",
  "lost_and_found",
] as const;
export type LedgerLocationType = (typeof LEDGER_LOCATION_TYPES)[number];

export const MOVEMENT_KINDS = [
  "manual_move",
  "adjustment",
  "receipt",
  "pick",
  "putback",
  "dispatch",
  "quality_conversion",
] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

export const REASON_CODES = [
  "opening_balance",
  "found_stock",
  "damage_write_off",
  "missing_write_off",
  "cycle_count_variance",
  "quarantine_release_to_good",
  "quarantine_scrap",
  "quarantine_return_to_supplier",
  "putaway_reclaim",
  "putaway_override",
  "outbound_shortage_write_off",
  "outbound_damaged_quarantine",
  "outbound_hold_quarantine",
  "outbound_pick_reclaim",
  "outbound_cart_handoff",
  "outbound_putback_override",
  "other",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export const PUTAWAY_RULE_KINDS = ["static_bin", "dynamic"] as const;
export type PutawayRuleKind = (typeof PUTAWAY_RULE_KINDS)[number];

export const ALLOCATION_MODES = ["all_or_nothing", "partial"] as const;
export type AllocationMode = (typeof ALLOCATION_MODES)[number];

export const EXPECTED_COMMITMENT_STATUSES = ["active", "consumed", "released"] as const;
export type ExpectedCommitmentStatus = (typeof EXPECTED_COMMITMENT_STATUSES)[number];

export const INVENTORY_ERROR_REASONS = {
  VALIDATION_FAILED: "inventory.validation_failed",
  RESOURCE_NOT_FOUND: "inventory.resource_not_found",
  ROLE_FORBIDDEN: "inventory.role_forbidden",
  RATE_LIMITED: "inventory.rate_limited",
  LOCATION_FROZEN: "inventory.location_frozen",
  LOCATION_INACTIVE: "inventory.location_inactive",
  VIRTUAL_LOCATION_REJECTED: "inventory.virtual_location_rejected",
  SAME_SOURCE_AND_DESTINATION: "inventory.same_source_and_destination",
  DESTINATION_ZONE_FORBIDDEN: "inventory.destination_zone_forbidden",
  QUARANTINE_ZONE_REQUIRED: "inventory.quarantine_zone_required",
  STATIC_BIN_RULE_MISMATCH: "inventory.static_bin_rule_mismatch",
  STATIC_BIN_ALREADY_BOUND: "inventory.static_bin_already_bound",
  PUTAWAY_RULE_BIN_MUST_BE_STATIC: "inventory.putaway_rule_bin_must_be_static",
  PUTAWAY_RULE_TARGET_ZONE_MUST_BE_STORAGE: "inventory.putaway_rule_target_zone_must_be_storage",
  PUTAWAY_RULE_REFERENCED: "inventory.putaway_rule_referenced",
  SKU_INACTIVE: "inventory.sku_inactive",
  CATEGORY_INACTIVE: "inventory.category_inactive",
  PACKAGING_INVALID: "inventory.packaging_invalid",
  BATCH_REQUIRED: "inventory.batch_required",
  BATCH_FORBIDDEN: "inventory.batch_forbidden",
  BATCH_NOT_FOUND: "inventory.batch_not_found",
  BATCH_HELD: "inventory.batch_held",
  INSUFFICIENT_ON_HAND: "inventory.insufficient_on_hand",
  INSUFFICIENT_AVAILABLE_FOR_WRITE_OFF: "inventory.insufficient_available_for_write_off",
  INSUFFICIENT_ALLOCATED_FOR_RELEASE: "inventory.insufficient_allocated_for_release",
  INSUFFICIENT_ELIGIBLE_STOCK: "inventory.insufficient_eligible_stock",
  STAGED_PUTAWAY_PROTECTED: "inventory.staged_putaway_protected",
  OTHER_REASON_EXPLANATION_REQUIRED: "inventory.other_reason_explanation_required",
  SKU_WEIGHT_REQUIRED_FOR_BIN: "inventory.sku_weight_required_for_bin",
  BIN_WEIGHT_CAPACITY_EXCEEDED: "inventory.bin_weight_capacity_exceeded",
  BIN_DIMENSION_CAPACITY_EXCEEDED: "inventory.bin_dimension_capacity_exceeded",
  NO_ELIGIBLE_PUTAWAY_BIN: "inventory.no_eligible_putaway_bin",
  EXPECTED_COMMITMENT_NOT_ACTIVE: "inventory.expected_commitment_not_active",
  INVALID_VIRTUAL_TRANSFER: "inventory.invalid_virtual_transfer",
} as const;

export type InventoryErrorReason =
  (typeof INVENTORY_ERROR_REASONS)[keyof typeof INVENTORY_ERROR_REASONS];

export interface PutawayRuleValidationInput {
  readonly ruleKind: PutawayRuleKind;
  readonly staticBinId: string | null;
  readonly skuId: string | null;
  readonly skuCategoryId: string | null;
  readonly targetZoneId: string | null;
  readonly minTierLevel: number | null;
  readonly maxTierLevel: number | null;
  readonly allowMixedSku: boolean;
  readonly allowMixedBatch: boolean;
  readonly priorityRank: number;
}

export function validationFieldError<T = never>(
  field: string,
  message: string,
  reason: InventoryErrorReason = INVENTORY_ERROR_REASONS.VALIDATION_FAILED,
): Result<T, AppError> {
  return err(
    createAppError("VALIDATION_ERROR", message, {
      reason,
      field,
      fieldErrors: { [field]: message },
    }),
  );
}

export function createInventoryNotFoundError(resourceName = "Inventory resource"): AppError {
  return createAppError("NOT_FOUND", `${resourceName} not found.`, {
    reason: INVENTORY_ERROR_REASONS.RESOURCE_NOT_FOUND,
  });
}

export function createInventoryForbiddenError(message: string): AppError {
  return createAppError("FORBIDDEN", message, {
    reason: INVENTORY_ERROR_REASONS.ROLE_FORBIDDEN,
  });
}

export function createInventoryConflictError(
  reason: InventoryErrorReason,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): AppError {
  return createAppError("CONFLICT", message, {
    reason,
    ...details,
  });
}

export function createInventoryFrozenError(
  message: string,
  details?: Readonly<Record<string, unknown>>,
): AppError {
  return createAppError("LOCATION_FROZEN", message, {
    reason: INVENTORY_ERROR_REASONS.LOCATION_FROZEN,
    ...details,
  });
}

export function createInventoryInsufficientStockError(
  reason: InventoryErrorReason,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): AppError {
  return createAppError("INSUFFICIENT_STOCK", message, {
    reason,
    ...details,
  });
}

export function createInventoryRateLimitError(retryAfterSeconds: number): AppError {
  return createAppError(
    "RATE_LIMITED",
    `Inventory write rate limit exceeded. Retry in ${retryAfterSeconds} seconds.`,
    {
      reason: INVENTORY_ERROR_REASONS.RATE_LIMITED,
      retryAfterSeconds,
    },
  );
}

export const MAX_POSTGRES_INT4 = 2_147_483_647;

export function validatePositiveIntegerQuantity(
  quantity: number,
  fieldName = "quantity",
): Result<number, AppError> {
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_POSTGRES_INT4) {
    return validationFieldError(
      fieldName,
      `${fieldName} must be a positive integer within PostgreSQL 32-bit bounds.`,
    );
  }
  return ok(quantity);
}

export function validateQuantBalanceWithinInt4(
  balance: number,
  fieldName = "quantity",
): Result<number, AppError> {
  if (!Number.isSafeInteger(balance) || balance < 0 || balance > MAX_POSTGRES_INT4) {
    return validationFieldError(
      fieldName,
      `${fieldName} would exceed PostgreSQL 32-bit integer balance limit (${MAX_POSTGRES_INT4}).`,
    );
  }
  return ok(balance);
}

export function validateAdjustmentReason(
  reasonCode: ReasonCode,
  reasonExplanation: string | null | undefined,
): Result<
  { readonly reasonCode: ReasonCode; readonly reasonExplanation: string | null },
  AppError
> {
  if (!REASON_CODES.includes(reasonCode)) {
    return validationFieldError("reasonCode", "Unsupported adjustment reason code.");
  }
  const trimmedExplanation =
    typeof reasonExplanation === "string" ? reasonExplanation.trim() : null;
  if (reasonCode === "other" && (!trimmedExplanation || trimmedExplanation.length === 0)) {
    return validationFieldError(
      "reasonExplanation",
      "Explanation is required when reason code is other.",
      INVENTORY_ERROR_REASONS.OTHER_REASON_EXPLANATION_REQUIRED,
    );
  }
  if (trimmedExplanation !== null && trimmedExplanation.length > 1000) {
    return validationFieldError(
      "reasonExplanation",
      "Reason explanation must be 1000 characters or fewer.",
    );
  }
  return ok({
    reasonCode,
    reasonExplanation:
      trimmedExplanation && trimmedExplanation.length > 0 ? trimmedExplanation : null,
  });
}

export function validatePutawayRuleInput(
  input: PutawayRuleValidationInput,
): Result<PutawayRuleValidationInput, AppError> {
  if (
    !Number.isInteger(input.priorityRank) ||
    input.priorityRank <= 0 ||
    input.priorityRank > MAX_POSTGRES_INT4
  ) {
    return validationFieldError(
      "priorityRank",
      "Priority rank must be a positive integer within PostgreSQL 32-bit bounds.",
    );
  }
  if (
    input.minTierLevel !== null &&
    (!Number.isInteger(input.minTierLevel) || input.minTierLevel < 1 || input.minTierLevel > 99)
  ) {
    return validationFieldError("minTierLevel", "Minimum tier level must be between 1 and 99.");
  }
  if (
    input.maxTierLevel !== null &&
    (!Number.isInteger(input.maxTierLevel) || input.maxTierLevel < 1 || input.maxTierLevel > 99)
  ) {
    return validationFieldError("maxTierLevel", "Maximum tier level must be between 1 and 99.");
  }
  if (
    input.minTierLevel !== null &&
    input.maxTierLevel !== null &&
    input.minTierLevel > input.maxTierLevel
  ) {
    return validationFieldError(
      "minTierLevel",
      "Minimum tier level cannot exceed maximum tier level.",
    );
  }

  if (input.ruleKind === "static_bin") {
    if (!input.staticBinId) {
      return validationFieldError("staticBinId", "Static bin rule requires a static bin.");
    }
    if (!input.skuId) {
      return validationFieldError("skuId", "Static bin rule requires a primary SKU.");
    }
    if (
      input.skuCategoryId !== null ||
      input.targetZoneId !== null ||
      input.minTierLevel !== null ||
      input.maxTierLevel !== null
    ) {
      return validationFieldError(
        "ruleKind",
        "Static bin rule cannot specify category, target zone, or tier preferences.",
      );
    }
    return ok(input);
  }

  if (input.staticBinId !== null) {
    return validationFieldError(
      "staticBinId",
      "Dynamic putaway rule cannot reference a static bin.",
    );
  }
  if (!input.skuId && !input.skuCategoryId) {
    return validationFieldError(
      "skuId",
      "Dynamic putaway rule requires at least one matching scope (SKU or SKU category).",
    );
  }
  const hasPlacementConstraint =
    input.targetZoneId !== null ||
    input.minTierLevel !== null ||
    input.maxTierLevel !== null ||
    !input.allowMixedSku ||
    !input.allowMixedBatch;
  if (!hasPlacementConstraint) {
    return validationFieldError(
      "targetZoneId",
      "Dynamic putaway rule requires at least one placement criterion (target zone, tier range, or mixing restriction).",
    );
  }
  return ok(input);
}
