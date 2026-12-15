import type { QualityStatus, QuantLocationType } from "./errors";

export interface StockQuantLockKey {
  readonly locationId: string;
  readonly locationType: QuantLocationType;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
}

function compareAscii(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function compareNullableAsciiNullsFirst(left: string | null, right: string | null): number {
  if (left === right) {
    return 0;
  }
  if (left === null) {
    return -1;
  }
  if (right === null) {
    return 1;
  }
  return compareAscii(left, right);
}

/**
 * Matches PostgreSQL ORDER BY location_id ASC, location_type ASC, sku_id ASC,
 * batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE to prevent AB-BA deadlocks (ADR-0003).
 */
export function compareStockQuantLockKeys(
  left: StockQuantLockKey,
  right: StockQuantLockKey,
): number {
  const locationCompare = compareAscii(left.locationId, right.locationId);
  if (locationCompare !== 0) {
    return locationCompare;
  }
  const typeCompare = compareAscii(left.locationType, right.locationType);
  if (typeCompare !== 0) {
    return typeCompare;
  }
  const skuCompare = compareAscii(left.skuId, right.skuId);
  if (skuCompare !== 0) {
    return skuCompare;
  }
  const batchCompare = compareNullableAsciiNullsFirst(left.batchId, right.batchId);
  if (batchCompare !== 0) {
    return batchCompare;
  }
  return compareAscii(left.qualityStatus, right.qualityStatus);
}

export function sortAndDeduplicateLockKeys(
  keys: readonly StockQuantLockKey[],
): StockQuantLockKey[] {
  const sorted = [...keys].sort(compareStockQuantLockKeys);
  const deduplicated: StockQuantLockKey[] = [];
  for (const key of sorted) {
    const previous = deduplicated.at(-1);
    if (!previous || compareStockQuantLockKeys(previous, key) !== 0) {
      deduplicated.push(key);
    }
  }
  return deduplicated;
}
