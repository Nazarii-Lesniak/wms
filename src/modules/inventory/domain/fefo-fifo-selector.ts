import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  type AllocationMode,
  createInventoryInsufficientStockError,
  INVENTORY_ERROR_REASONS,
  type QualityStatus,
  validatePositiveIntegerQuantity,
} from "./errors";
import type { PutawayZoneType } from "./putaway-cascade";

export type FefoExclusionReason = "expired" | "batch_hold" | "location_frozen" | "non_good_quality";

export interface FefoFifoCandidateQuant {
  readonly binId: string;
  readonly canonicalAddress: string;
  readonly pickSequence: number | null;
  readonly zoneType: PutawayZoneType;
  readonly isBinActive: boolean;
  readonly isBinFrozen: boolean;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantityOnHand: number;
  readonly quantityAllocated: number;
  readonly earliestReceiptAt: Date | null;
  readonly batchExpiryDate: string | null;
  readonly isBatchHeld: boolean;
}

export interface AllocationSlice {
  readonly binId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantity: number;
}

export interface ExcludedAllocationLot {
  readonly binId: string;
  readonly batchId: string | null;
  readonly reason: FefoExclusionReason;
}

export interface FefoFifoSelectionOutcome {
  readonly slices: readonly AllocationSlice[];
  readonly allocatedQuantity: number;
  readonly shortfall: number;
  readonly excludedReasons: readonly ExcludedAllocationLot[];
}

export function resolveUtcDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function compareEligibleFefoFifo(
  left: FefoFifoCandidateQuant,
  right: FefoFifoCandidateQuant,
  skuRequiresExpiry: boolean,
): number {
  if (skuRequiresExpiry) {
    const leftExpiry = left.batchExpiryDate ?? "9999-12-31";
    const rightExpiry = right.batchExpiryDate ?? "9999-12-31";
    if (leftExpiry !== rightExpiry) {
      return leftExpiry < rightExpiry ? -1 : 1;
    }
  } else {
    const leftReceipt = left.earliestReceiptAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const rightReceipt = right.earliestReceiptAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (leftReceipt !== rightReceipt) {
      return leftReceipt - rightReceipt;
    }
  }

  const leftSequence = left.pickSequence ?? Number.MAX_SAFE_INTEGER;
  const rightSequence = right.pickSequence ?? Number.MAX_SAFE_INTEGER;
  if (leftSequence !== rightSequence) {
    return leftSequence - rightSequence;
  }

  if (left.canonicalAddress < right.canonicalAddress) {
    return -1;
  }
  if (left.canonicalAddress > right.canonicalAddress) {
    return 1;
  }
  if (left.binId !== right.binId) {
    return left.binId < right.binId ? -1 : 1;
  }
  const leftBatch = left.batchId ?? "";
  const rightBatch = right.batchId ?? "";
  return leftBatch < rightBatch ? -1 : leftBatch > rightBatch ? 1 : 0;
}

export function selectFefoFifoSlices(params: {
  readonly skuId: string;
  readonly requestedQuantity: number;
  readonly mode: AllocationMode;
  readonly skuRequiresExpiry: boolean;
  readonly warehouseLocalToday: string;
  readonly candidates: readonly FefoFifoCandidateQuant[];
}): Result<FefoFifoSelectionOutcome, AppError> {
  const quantityResult = validatePositiveIntegerQuantity(params.requestedQuantity, "quantity");
  if (!quantityResult.ok) {
    return quantityResult;
  }

  const eligible: FefoFifoCandidateQuant[] = [];
  const excludedReasons: ExcludedAllocationLot[] = [];
  let nonStorageAvailableQuantity = 0;

  for (const candidate of params.candidates) {
    if (candidate.skuId !== params.skuId) {
      continue;
    }
    const available = candidate.quantityOnHand - candidate.quantityAllocated;
    if (available <= 0) {
      continue;
    }
    if (candidate.zoneType !== "storage" || !candidate.isBinActive) {
      const isExpired =
        candidate.batchExpiryDate !== null &&
        candidate.batchExpiryDate < params.warehouseLocalToday;
      if (
        candidate.isBinActive &&
        candidate.qualityStatus === "good" &&
        !candidate.isBinFrozen &&
        !candidate.isBatchHeld &&
        !isExpired
      ) {
        nonStorageAvailableQuantity += available;
      }
      continue;
    }

    if (candidate.isBinFrozen) {
      excludedReasons.push({
        binId: candidate.binId,
        batchId: candidate.batchId,
        reason: "location_frozen",
      });
      continue;
    }
    if (candidate.qualityStatus !== "good") {
      excludedReasons.push({
        binId: candidate.binId,
        batchId: candidate.batchId,
        reason: "non_good_quality",
      });
      continue;
    }
    if (candidate.isBatchHeld) {
      excludedReasons.push({
        binId: candidate.binId,
        batchId: candidate.batchId,
        reason: "batch_hold",
      });
      continue;
    }
    if (
      candidate.batchExpiryDate !== null &&
      candidate.batchExpiryDate < params.warehouseLocalToday
    ) {
      excludedReasons.push({
        binId: candidate.binId,
        batchId: candidate.batchId,
        reason: "expired",
      });
      continue;
    }

    eligible.push(candidate);
  }

  eligible.sort((left, right) => compareEligibleFefoFifo(left, right, params.skuRequiresExpiry));

  let remaining = params.requestedQuantity;
  const slices: AllocationSlice[] = [];
  for (const candidate of eligible) {
    if (remaining <= 0) {
      break;
    }
    const available = candidate.quantityOnHand - candidate.quantityAllocated;
    const take = Math.min(available, remaining);
    if (take > 0) {
      slices.push({
        binId: candidate.binId,
        skuId: candidate.skuId,
        batchId: candidate.batchId,
        qualityStatus: candidate.qualityStatus,
        quantity: take,
      });
      remaining -= take;
    }
  }

  const allocatedQuantity = params.requestedQuantity - remaining;
  const shortfall = remaining;

  if (params.mode === "all_or_nothing" && shortfall > 0) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        `Insufficient eligible stock for SKU ${params.skuId}: requested ${params.requestedQuantity}, available ${allocatedQuantity}, shortfall ${shortfall}.`,
        {
          requestedQuantity: params.requestedQuantity,
          availableQuantity: allocatedQuantity,
          shortfall,
          excludedReasons,
          ...(nonStorageAvailableQuantity > 0 ? { nonStorageAvailableQuantity } : {}),
        },
      ),
    );
  }

  return ok({
    slices,
    allocatedQuantity,
    shortfall,
    excludedReasons,
  });
}
