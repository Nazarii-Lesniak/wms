import type { DiscrepancyOutcomeTag } from "./constants";

export type AuditQualityStatus = "good" | "defect" | "quarantine";

export interface ExpectedQuantTuple {
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: AuditQualityStatus;
  readonly expectedQuantity: number;
}

export interface CountedTupleInput {
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: AuditQualityStatus;
  readonly countedQuantity: number;
}

export interface ComputedVarianceLine {
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: AuditQualityStatus;
  readonly expectedQuantity: number;
  readonly countedQuantity: number;
  readonly varianceQuantity: number;
  readonly outcomeTag: DiscrepancyOutcomeTag;
}

function buildTupleKey(
  skuId: string,
  batchId: string | null,
  qualityStatus: AuditQualityStatus,
): string {
  return `${skuId}::${batchId ?? "NONE"}::${qualityStatus}`;
}

export function classifyOutcomeTag(
  expectedQuantity: number,
  countedQuantity: number,
): DiscrepancyOutcomeTag {
  if (countedQuantity === expectedQuantity) {
    return "matched";
  }
  if (expectedQuantity > 0 && countedQuantity === 0) {
    return "missing_in_full";
  }
  if (countedQuantity < expectedQuantity) {
    return "shorted";
  }
  return "surplus";
}

/**
 * Computes whole-Bin tuple-by-tuple variance treating every omitted expected tuple as counted 0.
 */
export function computeWholeBinVariance(input: {
  readonly expectedTuples: readonly ExpectedQuantTuple[];
  readonly countedLines: readonly CountedTupleInput[];
}): {
  readonly lines: readonly ComputedVarianceLine[];
  readonly hasVariance: boolean;
} {
  const merged = new Map<
    string,
    {
      skuId: string;
      batchId: string | null;
      qualityStatus: AuditQualityStatus;
      expectedQuantity: number;
      countedQuantity: number;
    }
  >();

  for (const expected of input.expectedTuples) {
    const key = buildTupleKey(expected.skuId, expected.batchId, expected.qualityStatus);
    const existing = merged.get(key);
    if (existing) {
      existing.expectedQuantity += expected.expectedQuantity;
    } else {
      merged.set(key, {
        skuId: expected.skuId,
        batchId: expected.batchId,
        qualityStatus: expected.qualityStatus,
        expectedQuantity: expected.expectedQuantity,
        countedQuantity: 0,
      });
    }
  }

  for (const counted of input.countedLines) {
    const key = buildTupleKey(counted.skuId, counted.batchId, counted.qualityStatus);
    const existing = merged.get(key);
    if (existing) {
      existing.countedQuantity += counted.countedQuantity;
    } else {
      merged.set(key, {
        skuId: counted.skuId,
        batchId: counted.batchId,
        qualityStatus: counted.qualityStatus,
        expectedQuantity: 0,
        countedQuantity: counted.countedQuantity,
      });
    }
  }

  const lines: ComputedVarianceLine[] = [];
  let hasVariance = false;

  for (const entry of merged.values()) {
    const varianceQuantity = entry.countedQuantity - entry.expectedQuantity;
    if (varianceQuantity !== 0) {
      hasVariance = true;
    }
    lines.push({
      skuId: entry.skuId,
      batchId: entry.batchId,
      qualityStatus: entry.qualityStatus,
      expectedQuantity: entry.expectedQuantity,
      countedQuantity: entry.countedQuantity,
      varianceQuantity,
      outcomeTag: classifyOutcomeTag(entry.expectedQuantity, entry.countedQuantity),
    });
  }

  return { lines, hasVariance };
}

/**
 * Splits physical defect/quarantine findings for an expected good tuple into direct
 * Storage -> Quarantine reclassification (up to min(expectedGood, found)) and excess
 * via lost_and_found -> Quarantine.
 */
export function computeDirectReclassificationSplit(input: {
  readonly expectedGoodQuantity: number;
  readonly foundDamagedQuantity: number;
}): {
  readonly directReclassQuantity: number;
  readonly excessFromLostAndFoundQuantity: number;
} {
  const safeExpected = Math.max(0, input.expectedGoodQuantity);
  const safeFound = Math.max(0, input.foundDamagedQuantity);
  const directReclassQuantity = Math.min(safeExpected, safeFound);
  return {
    directReclassQuantity,
    excessFromLostAndFoundQuantity: safeFound - directReclassQuantity,
  };
}

/**
 * Evaluates batch expiry against the warehouse-local YYYY-MM-DD calendar date at Approval time.
 * A batch expiring on or before today is treated as expired.
 */
export function isBatchExpiredAtDate(
  expiryDateIso: string | null | undefined,
  warehouseLocalDateIso: string,
): boolean {
  if (!expiryDateIso) {
    return false;
  }
  return expiryDateIso.slice(0, 10) <= warehouseLocalDateIso.slice(0, 10);
}
