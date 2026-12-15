import type { AppError } from "@/shared/errors";
import {
  type ExcludedAllocationLot,
  type FefoExclusionReason,
  INVENTORY_ERROR_REASONS,
} from "../domain";

const REASON_TO_MESSAGE_KEY: Readonly<Record<string, string>> = {
  [INVENTORY_ERROR_REASONS.VALIDATION_FAILED]: "inventory.errors.validationFailed",
  [INVENTORY_ERROR_REASONS.RESOURCE_NOT_FOUND]: "inventory.errors.resourceNotFound",
  [INVENTORY_ERROR_REASONS.ROLE_FORBIDDEN]: "inventory.errors.roleForbidden",
  [INVENTORY_ERROR_REASONS.RATE_LIMITED]: "inventory.errors.rateLimited",
  [INVENTORY_ERROR_REASONS.LOCATION_FROZEN]: "inventory.errors.locationFrozen",
  [INVENTORY_ERROR_REASONS.LOCATION_INACTIVE]: "inventory.errors.locationInactive",
  [INVENTORY_ERROR_REASONS.VIRTUAL_LOCATION_REJECTED]: "inventory.errors.virtualLocationRejected",
  [INVENTORY_ERROR_REASONS.SAME_SOURCE_AND_DESTINATION]:
    "inventory.errors.sameSourceAndDestination",
  [INVENTORY_ERROR_REASONS.DESTINATION_ZONE_FORBIDDEN]: "inventory.errors.destinationZoneForbidden",
  [INVENTORY_ERROR_REASONS.QUARANTINE_ZONE_REQUIRED]: "inventory.errors.quarantineZoneRequired",
  [INVENTORY_ERROR_REASONS.STATIC_BIN_RULE_MISMATCH]: "inventory.errors.staticBinRuleMismatch",
  [INVENTORY_ERROR_REASONS.STATIC_BIN_ALREADY_BOUND]: "inventory.errors.staticBinAlreadyBound",
  [INVENTORY_ERROR_REASONS.PUTAWAY_RULE_BIN_MUST_BE_STATIC]:
    "inventory.errors.putawayRuleBinMustBeStatic",
  [INVENTORY_ERROR_REASONS.PUTAWAY_RULE_TARGET_ZONE_MUST_BE_STORAGE]:
    "inventory.errors.putawayRuleTargetZoneMustBeStorage",
  [INVENTORY_ERROR_REASONS.PUTAWAY_RULE_REFERENCED]: "inventory.errors.putawayRuleReferenced",
  [INVENTORY_ERROR_REASONS.SKU_INACTIVE]: "inventory.errors.skuInactive",
  [INVENTORY_ERROR_REASONS.CATEGORY_INACTIVE]: "inventory.errors.categoryInactive",
  [INVENTORY_ERROR_REASONS.PACKAGING_INVALID]: "inventory.errors.packagingInvalid",
  [INVENTORY_ERROR_REASONS.BATCH_REQUIRED]: "inventory.errors.batchRequired",
  [INVENTORY_ERROR_REASONS.BATCH_FORBIDDEN]: "inventory.errors.batchForbidden",
  [INVENTORY_ERROR_REASONS.BATCH_NOT_FOUND]: "inventory.errors.batchNotFound",
  [INVENTORY_ERROR_REASONS.BATCH_HELD]: "inventory.errors.batchHeld",
  [INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND]: "inventory.errors.insufficientOnHand",
  [INVENTORY_ERROR_REASONS.INSUFFICIENT_AVAILABLE_FOR_WRITE_OFF]:
    "inventory.errors.insufficientAvailableForWriteOff",
  [INVENTORY_ERROR_REASONS.INSUFFICIENT_ALLOCATED_FOR_RELEASE]:
    "inventory.errors.insufficientAllocatedForRelease",
  [INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK]:
    "inventory.errors.insufficientEligibleStock",
  [INVENTORY_ERROR_REASONS.OTHER_REASON_EXPLANATION_REQUIRED]:
    "inventory.errors.otherReasonExplanationRequired",
  [INVENTORY_ERROR_REASONS.SKU_WEIGHT_REQUIRED_FOR_BIN]: "inventory.errors.skuWeightRequiredForBin",
  [INVENTORY_ERROR_REASONS.BIN_WEIGHT_CAPACITY_EXCEEDED]:
    "inventory.errors.binWeightCapacityExceeded",
  [INVENTORY_ERROR_REASONS.BIN_DIMENSION_CAPACITY_EXCEEDED]:
    "inventory.errors.binDimensionCapacityExceeded",
  [INVENTORY_ERROR_REASONS.NO_ELIGIBLE_PUTAWAY_BIN]: "inventory.errors.noEligiblePutawayBin",
  [INVENTORY_ERROR_REASONS.EXPECTED_COMMITMENT_NOT_ACTIVE]:
    "inventory.errors.expectedCommitmentNotActive",
  [INVENTORY_ERROR_REASONS.INVALID_VIRTUAL_TRANSFER]: "inventory.errors.invalidVirtualTransfer",
};

const VALID_FEFO_EXCLUSION_REASONS = new Set<FefoExclusionReason>([
  "expired",
  "batch_hold",
  "location_frozen",
  "non_good_quality",
]);

function extractExcludedReasons(raw: unknown): readonly ExcludedAllocationLot[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const items: ExcludedAllocationLot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const candidate = entry as Record<string, unknown>;
    if (
      typeof candidate.binId === "string" &&
      (candidate.batchId === null || typeof candidate.batchId === "string") &&
      typeof candidate.reason === "string" &&
      VALID_FEFO_EXCLUSION_REASONS.has(candidate.reason as FefoExclusionReason)
    ) {
      items.push({
        binId: candidate.binId,
        batchId: candidate.batchId,
        reason: candidate.reason as FefoExclusionReason,
      });
    }
  }
  return items.length > 0 ? items : undefined;
}

export interface ResolvedInventoryError {
  readonly errorKey: string;
  readonly errorParams?: Readonly<Record<string, string | number>>;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly excludedReasons?: readonly ExcludedAllocationLot[];
}

export function resolveInventoryError(error: AppError): ResolvedInventoryError {
  const details = error.details;
  const reason = typeof details?.reason === "string" ? details.reason : null;
  const errorKey =
    reason && REASON_TO_MESSAGE_KEY[reason]
      ? REASON_TO_MESSAGE_KEY[reason]
      : `errors.${error.code}`;

  const errorParams: Record<string, string | number> = {};
  if (typeof details?.retryAfterSeconds === "number") {
    errorParams.seconds = details.retryAfterSeconds;
  }
  if (typeof details?.shortfall === "number") {
    errorParams.shortfall = details.shortfall;
  }
  if (typeof details?.availableQuantity === "number") {
    errorParams.available = details.availableQuantity;
  }

  let fieldErrors: Record<string, readonly string[]> | undefined;
  if (details?.fieldErrors && typeof details.fieldErrors === "object") {
    fieldErrors = {};
    for (const [field, value] of Object.entries(details.fieldErrors as Record<string, unknown>)) {
      const mappedKey =
        reason &&
        reason !== INVENTORY_ERROR_REASONS.VALIDATION_FAILED &&
        REASON_TO_MESSAGE_KEY[reason]
          ? REASON_TO_MESSAGE_KEY[reason]
          : mapInventoryZodFieldToTranslationKey(field);
      if (typeof value === "string") {
        fieldErrors[field] = [mappedKey];
      } else if (Array.isArray(value)) {
        const stringItems = value.filter((item): item is string => typeof item === "string");
        if (stringItems.length > 0) {
          fieldErrors[field] = stringItems.map(() => mappedKey);
        }
      }
    }
  }

  const excludedReasons = extractExcludedReasons(details?.excludedReasons);

  return {
    errorKey,
    errorParams: Object.keys(errorParams).length > 0 ? errorParams : undefined,
    fieldErrors,
    excludedReasons,
  };
}

const ZOD_FIELD_TO_KEY: Readonly<Record<string, string>> = {
  priorityRank: "inventory.validation.priorityRankInvalid",
  minTierLevel: "inventory.validation.tierRangeInvalid",
  maxTierLevel: "inventory.validation.tierRangeInvalid",
  staticBinId: "inventory.validation.staticBinRequired",
  skuId: "inventory.validation.skuRequired",
  batchId: "inventory.errors.batchRequired",
  packagingId: "inventory.errors.packagingInvalid",
  targetZoneId: "inventory.validation.placementCriterionRequired",
  quantity: "inventory.validation.quantityInvalid",
  quantityDelta: "inventory.validation.quantityDeltaInvalid",
  destinationBinId: "inventory.validation.destinationBinInvalid",
  reasonExplanation: "inventory.errors.otherReasonExplanationRequired",
};

export function mapInventoryZodFieldToTranslationKey(fieldName: string): string {
  return ZOD_FIELD_TO_KEY[fieldName] ?? "inventory.validation.genericInvalid";
}
