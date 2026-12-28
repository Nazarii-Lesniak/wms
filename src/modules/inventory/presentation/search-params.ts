import { isValidUuid } from "@/shared/ids";
import {
  LEDGER_LOCATION_TYPES,
  type LedgerLocationType,
  MOVEMENT_KINDS,
  type MovementKind,
  type PutawayRuleKind,
  QUALITY_STATUSES,
  QUANT_LOCATION_TYPES,
  type QualityStatus,
  type QuantLocationType,
  REASON_CODES,
  type ReasonCode,
} from "../domain";
import type {
  PutawayRuleListFilters,
  StockLedgerListFilters,
  StockQuantListFilters,
} from "../service";

export function parseStockSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Omit<StockQuantListFilters, "limit"> {
  const first = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  };

  const rawQuality = first("quality_status");
  const qualityStatus: QualityStatus | undefined = QUALITY_STATUSES.includes(
    rawQuality as QualityStatus,
  )
    ? (rawQuality as QualityStatus)
    : undefined;

  const rawLocationType = first("location_type");
  const locationType: QuantLocationType | undefined = QUANT_LOCATION_TYPES.includes(
    rawLocationType as QuantLocationType,
  )
    ? (rawLocationType as QuantLocationType)
    : undefined;

  const rawZoneId = first("zone_id")?.trim();
  const zoneId = rawZoneId && isValidUuid(rawZoneId) ? rawZoneId : undefined;
  const unplacedOnly = first("unplaced_only") === "true" ? true : undefined;
  const search = first("search")?.trim() || undefined;
  const rawAfter = first("after")?.trim();
  const after = rawAfter && isValidUuid(rawAfter) ? rawAfter : undefined;
  const rawBefore = first("before")?.trim();
  const before = !after && rawBefore && isValidUuid(rawBefore) ? rawBefore : undefined;

  return { qualityStatus, locationType, zoneId, unplacedOnly, search, after, before };
}

export function parseLedgerSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Omit<StockLedgerListFilters, "limit"> {
  const first = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  };

  const rawMovement = first("movement_kind");
  const movementKind: MovementKind | undefined = MOVEMENT_KINDS.includes(
    rawMovement as MovementKind,
  )
    ? (rawMovement as MovementKind)
    : undefined;

  const rawQuality = first("quality_status");
  const qualityStatus: QualityStatus | undefined = QUALITY_STATUSES.includes(
    rawQuality as QualityStatus,
  )
    ? (rawQuality as QualityStatus)
    : undefined;

  const rawLocationType = first("location_type");
  const locationType: LedgerLocationType | undefined = LEDGER_LOCATION_TYPES.includes(
    rawLocationType as LedgerLocationType,
  )
    ? (rawLocationType as LedgerLocationType)
    : undefined;

  const rawReasonCode = first("reason_code");
  const reasonCode: ReasonCode | undefined = REASON_CODES.includes(rawReasonCode as ReasonCode)
    ? (rawReasonCode as ReasonCode)
    : undefined;

  const rawSkuId = first("sku_id")?.trim();
  const skuId = rawSkuId && isValidUuid(rawSkuId) ? rawSkuId : undefined;

  const rawBatchId = first("batch_id")?.trim();
  const batchId = rawBatchId && isValidUuid(rawBatchId) ? rawBatchId : undefined;

  const rawLocationId = first("location_id")?.trim();
  const locationId = rawLocationId && isValidUuid(rawLocationId) ? rawLocationId : undefined;

  const search = first("search")?.trim() || undefined;
  const after = first("after")?.trim() || undefined;
  const before = !after ? first("before")?.trim() || undefined : undefined;

  return {
    skuId,
    batchId,
    locationId,
    locationType,
    movementKind,
    qualityStatus,
    reasonCode,
    search,
    after,
    before,
  };
}

export function parsePutawayRulesSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Omit<PutawayRuleListFilters, "limit"> {
  const first = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  };

  const rawKind = first("rule_kind");
  const ruleKind: PutawayRuleKind | undefined =
    rawKind === "static_bin" || rawKind === "dynamic" ? rawKind : undefined;
  const rawActive = first("is_active");
  const isActive = rawActive === "true" ? true : rawActive === "false" ? false : undefined;
  const rawSkuId = first("sku_id")?.trim();
  const skuId = rawSkuId && isValidUuid(rawSkuId) ? rawSkuId : undefined;
  const rawCategoryId = first("sku_category_id")?.trim();
  const skuCategoryId = rawCategoryId && isValidUuid(rawCategoryId) ? rawCategoryId : undefined;
  const rawStaticBinId = first("static_bin_id")?.trim();
  const staticBinId = rawStaticBinId && isValidUuid(rawStaticBinId) ? rawStaticBinId : undefined;
  const search = first("search")?.trim() || undefined;
  const after = first("after")?.trim() || undefined;
  const before = !after ? first("before")?.trim() || undefined : undefined;

  return { ruleKind, isActive, skuId, skuCategoryId, staticBinId, search, after, before };
}
