import { and, asc, desc, eq, gt, ilike, inArray, lt, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDatabase } from "@/shared/db/client";
import {
  batches,
  bins,
  expectedCommitments,
  putawayRules,
  skuCategories,
  skus,
  stockLedgerEntries,
  stockQuants,
  users,
  zones,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { isValidUuid } from "@/shared/ids";
import {
  INVENTORY_CURSOR_DEFAULT_LIMIT,
  INVENTORY_CURSOR_MAX_LIMIT,
  type LedgerLocationType,
  MAX_POSTGRES_INT4,
  type MovementKind,
  type PutawayRuleKind,
  type QualityStatus,
  type QuantLocationType,
  type ReasonCode,
} from "../domain";
import { StockLedgerRepository } from "./stock-ledger-repository";
import type {
  BoundaryTotalsSummary,
  DirectoryCursorPage,
  ExpectedCommitmentEntity,
  PutawayRuleDirectoryItem,
  PutawayRuleListFilters,
  ReconciliationSummary,
  StockLedgerDirectoryItem,
  StockLedgerListFilters,
  StockQuantDirectoryItem,
  StockQuantListFilters,
} from "./types";

export function clampInventoryCursorLimit(limit?: number): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return INVENTORY_CURSOR_DEFAULT_LIMIT;
  }
  return Math.max(1, Math.min(Math.trunc(limit), INVENTORY_CURSOR_MAX_LIMIT));
}

export function buildReconciliationSummary(params: {
  readonly physicalAndCartOnHandTotal: number;
  readonly netBoundaryLedgerDelta: number;
}): ReconciliationSummary {
  return {
    physicalAndCartOnHandTotal: params.physicalAndCartOnHandTotal,
    netBoundaryLedgerDelta: params.netBoundaryLedgerDelta,
    discrepancy: params.physicalAndCartOnHandTotal - params.netBoundaryLedgerDelta,
  };
}

const UTC_ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?Z$/;

function parseStrictUtcIsoTimestamp(iso: string): Date | null {
  const match = UTC_ISO_TIMESTAMP_PATTERN.exec(iso);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  // PostgreSQL timestamptz calendars have no year 0 (year 0000 raises SQLSTATE 22008).
  if (year < 1) {
    return null;
  }
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const parsed = new Date(iso);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day ||
    parsed.getUTCHours() !== hour ||
    parsed.getUTCMinutes() !== minute ||
    parsed.getUTCSeconds() !== second
  ) {
    return null;
  }
  return parsed;
}

function toUtcIsoString(value: Date | string): string {
  return typeof value === "string" ? value : value.toISOString();
}

export function buildLedgerCursorCondition(
  anchor: {
    readonly createdAt: Date;
    readonly createdAtIso?: string;
    readonly id: string;
  },
  direction: "after" | "before" = "after",
): SQL {
  const anchorTimestamp = sql`${anchor.createdAtIso ?? anchor.createdAt.toISOString()}::timestamptz`;
  if (direction === "before") {
    return sql`(${stockLedgerEntries.createdAt} > ${anchorTimestamp} OR (${stockLedgerEntries.createdAt} = ${anchorTimestamp} AND ${stockLedgerEntries.id} > ${anchor.id}))`;
  }
  return sql`(${stockLedgerEntries.createdAt} < ${anchorTimestamp} OR (${stockLedgerEntries.createdAt} = ${anchorTimestamp} AND ${stockLedgerEntries.id} < ${anchor.id}))`;
}

function escapeLikePattern(raw: string): string {
  return raw.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

export function encodeLedgerCursor(createdAt: Date | string, id: string): string {
  return `${toUtcIsoString(createdAt)}|${id}`;
}

export function decodeLedgerCursor(
  cursor: string,
): { readonly createdAt: Date; readonly createdAtIso: string; readonly id: string } | null {
  const separator = cursor.indexOf("|");
  if (separator <= 0) {
    return null;
  }
  const iso = cursor.slice(0, separator);
  const id = cursor.slice(separator + 1);
  const parsed = parseStrictUtcIsoTimestamp(iso);
  if (!parsed || !isValidUuid(id)) {
    return null;
  }
  return { createdAt: parsed, createdAtIso: iso, id };
}

export function encodePutawayRuleCursor(
  priorityRank: number,
  createdAt: Date | string,
  id: string,
): string {
  return `${priorityRank}|${toUtcIsoString(createdAt)}|${id}`;
}

export function decodePutawayRuleCursor(cursor: string): {
  readonly priorityRank: number;
  readonly createdAt: Date;
  readonly createdAtIso: string;
  readonly id: string;
} | null {
  const parts = cursor.split("|");
  if (parts.length !== 3) {
    return null;
  }
  const [rawRank, rawIso, rawId] = parts;
  if (!rawRank || !rawIso || !rawId) {
    return null;
  }
  const priorityRank = Number(rawRank);
  const createdAt = parseStrictUtcIsoTimestamp(rawIso);
  if (
    !Number.isInteger(priorityRank) ||
    priorityRank <= 0 ||
    priorityRank > MAX_POSTGRES_INT4 ||
    !createdAt ||
    !isValidUuid(rawId)
  ) {
    return null;
  }
  return { priorityRank, createdAt, createdAtIso: rawIso, id: rawId };
}

export function buildPutawayRuleCursorCondition(
  anchor: {
    readonly priorityRank: number;
    readonly createdAt: Date;
    readonly createdAtIso?: string;
    readonly id: string;
  },
  direction: "after" | "before" = "after",
): SQL {
  const anchorTimestamp = sql`${anchor.createdAtIso ?? anchor.createdAt.toISOString()}::timestamptz`;
  if (direction === "before") {
    return sql`(${putawayRules.priorityRank} < ${anchor.priorityRank} OR (${putawayRules.priorityRank} = ${anchor.priorityRank} AND (${putawayRules.createdAt} < ${anchorTimestamp} OR (${putawayRules.createdAt} = ${anchorTimestamp} AND ${putawayRules.id} < ${anchor.id}))))`;
  }
  return sql`(${putawayRules.priorityRank} > ${anchor.priorityRank} OR (${putawayRules.priorityRank} = ${anchor.priorityRank} AND (${putawayRules.createdAt} > ${anchorTimestamp} OR (${putawayRules.createdAt} = ${anchorTimestamp} AND ${putawayRules.id} > ${anchor.id}))))`;
}

export class InventoryQueryRepository {
  private readonly ledgerRepository = new StockLedgerRepository();

  async listStockQuants(
    warehouseId: string,
    filters: StockQuantListFilters & { readonly activeRole?: string },
  ): Promise<
    DirectoryCursorPage<StockQuantDirectoryItem> & {
      readonly reconciliation: ReconciliationSummary;
      readonly unplacedCommitmentsCount: number;
      readonly unplacedCommitments: readonly ExpectedCommitmentEntity[];
    }
  > {
    const database = getDatabase();
    const limit = clampInventoryCursorLimit(filters.limit);
    const conditions: SQL[] = [
      eq(stockQuants.warehouseId, warehouseId),
      or(
        sql`${stockQuants.quantityOnHand} > 0`,
        sql`${stockQuants.quantityAllocated} > 0`,
        sql`${stockQuants.quantityExpected} > 0`,
      ) ?? sql`TRUE`,
    ];

    const isAuditor = filters.activeRole === "inventory_auditor";
    if (!isAuditor && filters.skuId && isValidUuid(filters.skuId)) {
      conditions.push(eq(stockQuants.skuId, filters.skuId));
    }
    if (!isAuditor && filters.batchId && isValidUuid(filters.batchId)) {
      conditions.push(eq(stockQuants.batchId, filters.batchId));
    }
    if (filters.zoneId && isValidUuid(filters.zoneId)) {
      conditions.push(eq(bins.zoneId, filters.zoneId));
    }
    if (filters.binId && isValidUuid(filters.binId)) {
      conditions.push(
        and(eq(stockQuants.locationType, "bin"), eq(stockQuants.locationId, filters.binId)) ??
          sql`FALSE`,
      );
    }
    if (filters.locationType) {
      conditions.push(eq(stockQuants.locationType, filters.locationType));
    }
    if (!isAuditor && filters.qualityStatus) {
      conditions.push(eq(stockQuants.qualityStatus, filters.qualityStatus));
    }
    if (!isAuditor && filters.unplacedOnly) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM expected_commitments ec
          WHERE ec.warehouse_id = ${stockQuants.warehouseId}
            AND ${stockQuants.locationType} = 'bin'
            AND ec.bin_id = ${stockQuants.locationId}
            AND ec.sku_id = ${stockQuants.skuId}
            AND ec.batch_id IS NOT DISTINCT FROM ${stockQuants.batchId}
            AND ec.quality_status = ${stockQuants.qualityStatus}
            AND ec.status = 'active'
            AND ec.is_unplaced = TRUE
        )`,
      );
    }
    if (filters.search && filters.search.trim().length > 0) {
      const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
      conditions.push(
        isAuditor
          ? ilike(bins.canonicalAddress, pattern)
          : (or(
              ilike(skus.skuCode, pattern),
              ilike(skus.name, pattern),
              ilike(bins.canonicalAddress, pattern),
              ilike(batches.batchNumber, pattern),
            ) ?? sql`TRUE`),
      );
    }

    const validAfter = filters.after && isValidUuid(filters.after) ? filters.after : undefined;
    const validBefore =
      !validAfter && filters.before && isValidUuid(filters.before) ? filters.before : undefined;
    if (validAfter) {
      conditions.push(gt(stockQuants.id, validAfter));
    } else if (validBefore) {
      conditions.push(lt(stockQuants.id, validBefore));
    }

    const rows = await database
      .select({
        id: stockQuants.id,
        warehouseId: stockQuants.warehouseId,
        locationType: stockQuants.locationType,
        locationId: stockQuants.locationId,
        skuId: stockQuants.skuId,
        batchId: stockQuants.batchId,
        qualityStatus: stockQuants.qualityStatus,
        quantityOnHand: stockQuants.quantityOnHand,
        quantityAllocated: stockQuants.quantityAllocated,
        quantityExpected: stockQuants.quantityExpected,
        earliestReceiptAt: stockQuants.earliestReceiptAt,
        createdAt: stockQuants.createdAt,
        updatedAt: stockQuants.updatedAt,
        skuCode: skus.skuCode,
        skuName: skus.name,
        baseUom: skus.baseUom,
        batchNumber: batches.batchNumber,
        batchExpiryDate: batches.expiryDate,
        isBatchHeld: batches.isHeld,
        binCanonicalAddress: bins.canonicalAddress,
        zoneId: bins.zoneId,
        zoneCode: zones.code,
        zoneType: zones.zoneType,
        isBinFrozen: bins.isFrozen,
      })
      .from(stockQuants)
      .innerJoin(
        skus,
        and(eq(skus.warehouseId, stockQuants.warehouseId), eq(skus.id, stockQuants.skuId)),
      )
      .leftJoin(
        batches,
        and(eq(batches.warehouseId, stockQuants.warehouseId), eq(batches.id, stockQuants.batchId)),
      )
      .leftJoin(
        bins,
        and(
          eq(bins.warehouseId, stockQuants.warehouseId),
          eq(bins.id, stockQuants.locationId),
          eq(stockQuants.locationType, "bin"),
        ),
      )
      .leftJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(and(...conditions))
      .orderBy(validBefore ? desc(stockQuants.id) : asc(stockQuants.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const slicedRows = hasMore ? rows.slice(0, limit) : rows;
    const pageRows = validBefore ? slicedRows.reverse() : slicedRows;
    const hasNext = validBefore ? pageRows.length > 0 : hasMore;
    const hasPrev = validBefore ? hasMore : Boolean(validAfter);
    const firstItem = pageRows[0];
    const lastItem = pageRows.at(-1);

    const [onHandRows, boundaryTotals, unplacedRows] = await Promise.all([
      database
        .select({
          totalOnHand: sql<string>`COALESCE(SUM(${stockQuants.quantityOnHand}), 0)::bigint`,
        })
        .from(stockQuants)
        .where(eq(stockQuants.warehouseId, warehouseId)),
      this.ledgerRepository.computeBoundaryTotalsInTx(database, warehouseId),
      database
        .select()
        .from(expectedCommitments)
        .where(
          and(
            eq(expectedCommitments.warehouseId, warehouseId),
            eq(expectedCommitments.status, "active"),
            eq(expectedCommitments.isUnplaced, true),
          ),
        )
        .orderBy(asc(expectedCommitments.createdAt), asc(expectedCommitments.id)),
    ]);

    const physicalAndCartOnHandTotal = Number(onHandRows[0]?.totalOnHand ?? 0);
    const reconciliation = buildReconciliationSummary({
      physicalAndCartOnHandTotal,
      netBoundaryLedgerDelta: boundaryTotals.netBoundaryOffset,
    });
    const unplacedKeySet = new Set(
      unplacedRows.map(
        (row) => `${row.binId}:${row.skuId}:${row.batchId ?? "null"}:${row.qualityStatus}`,
      ),
    );

    return {
      items: pageRows.map((row) => ({
        id: row.id,
        warehouseId: row.warehouseId,
        locationType: row.locationType as QuantLocationType,
        locationId: row.locationId,
        skuId: row.skuId,
        batchId: row.batchId,
        qualityStatus: row.qualityStatus as QualityStatus,
        quantityOnHand: row.quantityOnHand,
        quantityAllocated: row.quantityAllocated,
        quantityAvailable: Math.max(0, row.quantityOnHand - row.quantityAllocated),
        quantityExpected: row.quantityExpected,
        earliestReceiptAt: row.earliestReceiptAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        skuCode: row.skuCode,
        skuName: row.skuName,
        baseUom: row.baseUom,
        batchNumber: row.batchNumber,
        batchExpiryDate: row.batchExpiryDate,
        isBatchHeld: row.isBatchHeld ?? false,
        binCanonicalAddress: row.binCanonicalAddress,
        zoneId: row.zoneId,
        zoneCode: row.zoneCode,
        zoneType: row.zoneType,
        isBinFrozen: row.isBinFrozen ?? false,
        hasUnplacedCommitment:
          row.locationType === "bin" &&
          unplacedKeySet.has(
            `${row.locationId}:${row.skuId}:${row.batchId ?? "null"}:${row.qualityStatus}`,
          ),
      })),
      hasNext,
      hasPrev,
      nextCursor: hasNext && lastItem ? lastItem.id : null,
      prevCursor: hasPrev && firstItem ? firstItem.id : null,
      reconciliation,
      unplacedCommitmentsCount: unplacedRows.length,
      unplacedCommitments: unplacedRows.map((row) => ({
        id: row.id,
        warehouseId: row.warehouseId,
        binId: row.binId,
        skuId: row.skuId,
        batchId: row.batchId,
        qualityStatus: row.qualityStatus as QualityStatus,
        quantity: row.quantity,
        putawayRuleId: row.putawayRuleId,
        sourceReference: row.sourceReference,
        status: row.status as "active" | "consumed" | "released",
        isUnplaced: row.isUnplaced,
        createdByUserId: row.createdByUserId,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
    };
  }

  async listStockLedgerEntries(
    warehouseId: string,
    filters: StockLedgerListFilters & { readonly activeRole?: string },
  ): Promise<
    DirectoryCursorPage<StockLedgerDirectoryItem> & {
      readonly boundaryTotals: BoundaryTotalsSummary;
    }
  > {
    const database = getDatabase();
    const limit = clampInventoryCursorLimit(filters.limit);
    const fromBins = alias(bins, "from_bins");
    const toBins = alias(bins, "to_bins");

    const conditions: SQL[] = [eq(stockLedgerEntries.warehouseId, warehouseId)];

    const isAuditor = filters.activeRole === "inventory_auditor";
    if (!isAuditor && filters.skuId && isValidUuid(filters.skuId)) {
      conditions.push(eq(stockLedgerEntries.skuId, filters.skuId));
    }
    if (!isAuditor && filters.batchId && isValidUuid(filters.batchId)) {
      conditions.push(eq(stockLedgerEntries.batchId, filters.batchId));
    }
    if (filters.binId && isValidUuid(filters.binId)) {
      conditions.push(
        or(
          and(
            eq(stockLedgerEntries.fromLocationType, "bin"),
            eq(stockLedgerEntries.fromLocationId, filters.binId),
          ),
          and(
            eq(stockLedgerEntries.toLocationType, "bin"),
            eq(stockLedgerEntries.toLocationId, filters.binId),
          ),
        ) ?? sql`FALSE`,
      );
    }
    if (filters.locationId && isValidUuid(filters.locationId)) {
      conditions.push(
        or(
          and(
            filters.locationType
              ? eq(stockLedgerEntries.fromLocationType, filters.locationType)
              : sql`${stockLedgerEntries.fromLocationType} IN ('bin', 'cart_user')`,
            eq(stockLedgerEntries.fromLocationId, filters.locationId),
          ),
          and(
            filters.locationType
              ? eq(stockLedgerEntries.toLocationType, filters.locationType)
              : sql`${stockLedgerEntries.toLocationType} IN ('bin', 'cart_user')`,
            eq(stockLedgerEntries.toLocationId, filters.locationId),
          ),
        ) ?? sql`FALSE`,
      );
    }
    if (filters.locationType) {
      conditions.push(
        or(
          eq(stockLedgerEntries.fromLocationType, filters.locationType),
          eq(stockLedgerEntries.toLocationType, filters.locationType),
        ) ?? sql`FALSE`,
      );
    }
    if (filters.movementKind) {
      conditions.push(eq(stockLedgerEntries.movementKind, filters.movementKind));
    }
    if (filters.qualityStatus) {
      conditions.push(eq(stockLedgerEntries.qualityStatus, filters.qualityStatus));
    }
    if (filters.reasonCode) {
      conditions.push(eq(stockLedgerEntries.reasonCode, filters.reasonCode));
    }
    if (filters.search && filters.search.trim().length > 0) {
      const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
      conditions.push(
        isAuditor
          ? (or(
              ilike(fromBins.canonicalAddress, pattern),
              ilike(toBins.canonicalAddress, pattern),
              ilike(stockLedgerEntries.operationReference, pattern),
            ) ?? sql`TRUE`)
          : (or(
              ilike(skus.skuCode, pattern),
              ilike(skus.name, pattern),
              ilike(batches.batchNumber, pattern),
              ilike(fromBins.canonicalAddress, pattern),
              ilike(toBins.canonicalAddress, pattern),
              ilike(stockLedgerEntries.operationReference, pattern),
            ) ?? sql`TRUE`),
      );
    }
    const afterAnchor = filters.after ? decodeLedgerCursor(filters.after) : null;
    const beforeAnchor = !afterAnchor && filters.before ? decodeLedgerCursor(filters.before) : null;
    if (afterAnchor) {
      conditions.push(buildLedgerCursorCondition(afterAnchor, "after"));
    } else if (beforeAnchor) {
      conditions.push(buildLedgerCursorCondition(beforeAnchor, "before"));
    }

    const rows = await database
      .select({
        id: stockLedgerEntries.id,
        warehouseId: stockLedgerEntries.warehouseId,
        skuId: stockLedgerEntries.skuId,
        batchId: stockLedgerEntries.batchId,
        qualityStatus: stockLedgerEntries.qualityStatus,
        quantity: stockLedgerEntries.quantity,
        fromLocationType: stockLedgerEntries.fromLocationType,
        fromLocationId: stockLedgerEntries.fromLocationId,
        toLocationType: stockLedgerEntries.toLocationType,
        toLocationId: stockLedgerEntries.toLocationId,
        movementKind: stockLedgerEntries.movementKind,
        reasonCode: stockLedgerEntries.reasonCode,
        reasonExplanation: stockLedgerEntries.reasonExplanation,
        putawayRuleId: stockLedgerEntries.putawayRuleId,
        operationReference: stockLedgerEntries.operationReference,
        actorUserId: stockLedgerEntries.actorUserId,
        createdAt: stockLedgerEntries.createdAt,
        createdAtIso: sql<string>`to_char(${stockLedgerEntries.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        skuCode: skus.skuCode,
        skuName: skus.name,
        baseUom: skus.baseUom,
        batchNumber: batches.batchNumber,
        fromBinCanonicalAddress: fromBins.canonicalAddress,
        toBinCanonicalAddress: toBins.canonicalAddress,
        actorDisplayName: users.displayName,
      })
      .from(stockLedgerEntries)
      .innerJoin(
        skus,
        and(
          eq(skus.warehouseId, stockLedgerEntries.warehouseId),
          eq(skus.id, stockLedgerEntries.skuId),
        ),
      )
      .leftJoin(
        batches,
        and(
          eq(batches.warehouseId, stockLedgerEntries.warehouseId),
          eq(batches.id, stockLedgerEntries.batchId),
        ),
      )
      .leftJoin(
        fromBins,
        and(
          eq(fromBins.warehouseId, stockLedgerEntries.warehouseId),
          eq(fromBins.id, stockLedgerEntries.fromLocationId),
          eq(stockLedgerEntries.fromLocationType, "bin"),
        ),
      )
      .leftJoin(
        toBins,
        and(
          eq(toBins.warehouseId, stockLedgerEntries.warehouseId),
          eq(toBins.id, stockLedgerEntries.toLocationId),
          eq(stockLedgerEntries.toLocationType, "bin"),
        ),
      )
      .leftJoin(users, eq(users.id, stockLedgerEntries.actorUserId))
      .where(and(...conditions))
      .orderBy(
        ...(beforeAnchor
          ? [asc(stockLedgerEntries.createdAt), asc(stockLedgerEntries.id)]
          : [desc(stockLedgerEntries.createdAt), desc(stockLedgerEntries.id)]),
      )
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const slicedRows = hasMore ? rows.slice(0, limit) : rows;
    const pageRows = beforeAnchor ? slicedRows.reverse() : slicedRows;
    const hasNext = beforeAnchor ? pageRows.length > 0 : hasMore;
    const hasPrev = beforeAnchor ? hasMore : Boolean(afterAnchor);
    const firstItem = pageRows[0];
    const lastItem = pageRows.at(-1);
    const boundaryTotals = await this.ledgerRepository.computeBoundaryTotalsInTx(
      database,
      warehouseId,
    );

    return {
      items: pageRows.map((row) => ({
        id: row.id,
        warehouseId: row.warehouseId,
        skuId: row.skuId,
        batchId: row.batchId,
        qualityStatus: row.qualityStatus as QualityStatus,
        quantity: row.quantity,
        fromLocationType: row.fromLocationType as LedgerLocationType,
        fromLocationId: row.fromLocationId,
        toLocationType: row.toLocationType as LedgerLocationType,
        toLocationId: row.toLocationId,
        movementKind: row.movementKind as MovementKind,
        reasonCode: row.reasonCode as ReasonCode | null,
        reasonExplanation: row.reasonExplanation,
        putawayRuleId: row.putawayRuleId,
        operationReference: row.operationReference,
        actorUserId: row.actorUserId,
        createdAt: row.createdAt,
        skuCode: row.skuCode,
        skuName: row.skuName,
        baseUom: row.baseUom,
        batchNumber: row.batchNumber,
        fromBinCanonicalAddress: row.fromBinCanonicalAddress,
        toBinCanonicalAddress: row.toBinCanonicalAddress,
        actorDisplayName: row.actorDisplayName,
      })),
      hasNext,
      hasPrev,
      nextCursor:
        hasNext && lastItem ? encodeLedgerCursor(lastItem.createdAtIso, lastItem.id) : null,
      prevCursor:
        hasPrev && firstItem ? encodeLedgerCursor(firstItem.createdAtIso, firstItem.id) : null,
      boundaryTotals,
    };
  }

  async listPutawayRules(
    warehouseId: string,
    filters: PutawayRuleListFilters,
  ): Promise<DirectoryCursorPage<PutawayRuleDirectoryItem>> {
    const database = getDatabase();
    const limit = clampInventoryCursorLimit(filters.limit);
    const conditions: SQL[] = [eq(putawayRules.warehouseId, warehouseId)];

    if (filters.ruleKind) {
      conditions.push(eq(putawayRules.ruleKind, filters.ruleKind));
    }
    if (filters.isActive !== undefined) {
      conditions.push(eq(putawayRules.isActive, filters.isActive));
    }
    if (filters.skuId && isValidUuid(filters.skuId)) {
      conditions.push(eq(putawayRules.skuId, filters.skuId));
    }
    if (filters.skuCategoryId && isValidUuid(filters.skuCategoryId)) {
      conditions.push(eq(putawayRules.skuCategoryId, filters.skuCategoryId));
    }
    if (filters.staticBinId && isValidUuid(filters.staticBinId)) {
      conditions.push(eq(putawayRules.staticBinId, filters.staticBinId));
    }
    if (filters.search && filters.search.trim().length > 0) {
      const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
      conditions.push(
        or(
          ilike(skus.skuCode, pattern),
          ilike(skus.name, pattern),
          ilike(skuCategories.name, pattern),
          ilike(bins.canonicalAddress, pattern),
          ilike(zones.code, pattern),
          ilike(zones.displayName, pattern),
        ) ?? sql`TRUE`,
      );
    }

    const afterAnchor = filters.after ? decodePutawayRuleCursor(filters.after) : null;
    const beforeAnchor =
      !afterAnchor && filters.before ? decodePutawayRuleCursor(filters.before) : null;
    if (afterAnchor) {
      conditions.push(buildPutawayRuleCursorCondition(afterAnchor, "after"));
    } else if (beforeAnchor) {
      conditions.push(buildPutawayRuleCursorCondition(beforeAnchor, "before"));
    }

    const rows = await database
      .select({
        id: putawayRules.id,
        warehouseId: putawayRules.warehouseId,
        ruleKind: putawayRules.ruleKind,
        staticBinId: putawayRules.staticBinId,
        skuId: putawayRules.skuId,
        skuCategoryId: putawayRules.skuCategoryId,
        targetZoneId: putawayRules.targetZoneId,
        minTierLevel: putawayRules.minTierLevel,
        maxTierLevel: putawayRules.maxTierLevel,
        allowMixedSku: putawayRules.allowMixedSku,
        allowMixedBatch: putawayRules.allowMixedBatch,
        priorityRank: putawayRules.priorityRank,
        isActive: putawayRules.isActive,
        createdAt: putawayRules.createdAt,
        createdAtIso: sql<string>`to_char(${putawayRules.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        updatedAt: putawayRules.updatedAt,
        staticBinCanonicalAddress: bins.canonicalAddress,
        skuCode: skus.skuCode,
        skuName: skus.name,
        skuCategoryName: skuCategories.name,
        targetZoneCode: zones.code,
        targetZoneName: zones.displayName,
      })
      .from(putawayRules)
      .leftJoin(
        bins,
        and(eq(bins.warehouseId, putawayRules.warehouseId), eq(bins.id, putawayRules.staticBinId)),
      )
      .leftJoin(
        skus,
        and(eq(skus.warehouseId, putawayRules.warehouseId), eq(skus.id, putawayRules.skuId)),
      )
      .leftJoin(
        skuCategories,
        and(
          eq(skuCategories.warehouseId, putawayRules.warehouseId),
          eq(skuCategories.id, putawayRules.skuCategoryId),
        ),
      )
      .leftJoin(
        zones,
        and(
          eq(zones.warehouseId, putawayRules.warehouseId),
          eq(zones.id, putawayRules.targetZoneId),
        ),
      )
      .where(and(...conditions))
      .orderBy(
        ...(beforeAnchor
          ? [desc(putawayRules.priorityRank), desc(putawayRules.createdAt), desc(putawayRules.id)]
          : [asc(putawayRules.priorityRank), asc(putawayRules.createdAt), asc(putawayRules.id)]),
      )
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const slicedRows = hasMore ? rows.slice(0, limit) : rows;
    const pageRows = beforeAnchor ? slicedRows.reverse() : slicedRows;
    const hasNext = beforeAnchor ? pageRows.length > 0 : hasMore;
    const hasPrev = beforeAnchor ? hasMore : Boolean(afterAnchor);
    const firstItem = pageRows[0];
    const lastItem = pageRows.at(-1);

    return {
      items: pageRows.map((row) => ({
        id: row.id,
        warehouseId: row.warehouseId,
        ruleKind: row.ruleKind as PutawayRuleKind,
        staticBinId: row.staticBinId,
        skuId: row.skuId,
        skuCategoryId: row.skuCategoryId,
        targetZoneId: row.targetZoneId,
        minTierLevel: row.minTierLevel,
        maxTierLevel: row.maxTierLevel,
        allowMixedSku: row.allowMixedSku,
        allowMixedBatch: row.allowMixedBatch,
        priorityRank: row.priorityRank,
        isActive: row.isActive,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        staticBinCanonicalAddress: row.staticBinCanonicalAddress,
        skuCode: row.skuCode,
        skuName: row.skuName,
        skuCategoryName: row.skuCategoryName,
        targetZoneCode: row.targetZoneCode,
        targetZoneName: row.targetZoneName,
      })),
      hasNext,
      hasPrev,
      nextCursor:
        hasNext && lastItem
          ? encodePutawayRuleCursor(lastItem.priorityRank, lastItem.createdAtIso, lastItem.id)
          : null,
      prevCursor:
        hasPrev && firstItem
          ? encodePutawayRuleCursor(firstItem.priorityRank, firstItem.createdAtIso, firstItem.id)
          : null,
    };
  }

  async listBinOnHandBaselineInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
  ): Promise<
    readonly {
      readonly skuId: string;
      readonly batchId: string | null;
      readonly qualityStatus: "good" | "defect" | "quarantine";
      readonly expectedQuantity: number;
    }[]
  > {
    const rows = await transaction
      .select({
        skuId: stockQuants.skuId,
        batchId: stockQuants.batchId,
        qualityStatus: stockQuants.qualityStatus,
        expectedQuantity: stockQuants.quantityOnHand,
      })
      .from(stockQuants)
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "bin"),
          eq(stockQuants.locationId, binId),
          gt(stockQuants.quantityOnHand, 0),
        ),
      );
    return rows.map((row) => ({
      skuId: row.skuId,
      batchId: row.batchId,
      qualityStatus: row.qualityStatus as "good" | "defect" | "quarantine",
      expectedQuantity: row.expectedQuantity,
    }));
  }

  async listActiveStorageBinIdsForSkusInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuIds: readonly string[],
  ): Promise<readonly string[]> {
    if (skuIds.length === 0) return [];
    const rows = await transaction
      .selectDistinct({ binId: stockQuants.locationId })
      .from(stockQuants)
      .innerJoin(
        bins,
        and(eq(bins.warehouseId, stockQuants.warehouseId), eq(bins.id, stockQuants.locationId)),
      )
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "bin"),
          inArray(stockQuants.skuId, [...skuIds]),
          gt(stockQuants.quantityOnHand, 0),
          eq(bins.isActive, true),
          eq(zones.zoneType, "storage"),
        ),
      );
    return rows.map((row) => row.binId);
  }

  async inspectBinsAllocatedExpectedInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, { readonly hasAllocated: boolean; readonly hasExpected: boolean }>
  > {
    const result = new Map<
      string,
      { readonly hasAllocated: boolean; readonly hasExpected: boolean }
    >();
    if (binIds.length === 0) return result;
    const rows = await transaction
      .select({
        binId: stockQuants.locationId,
        allocated: stockQuants.quantityAllocated,
        expected: stockQuants.quantityExpected,
      })
      .from(stockQuants)
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "bin"),
          inArray(stockQuants.locationId, [...binIds]),
        ),
      );
    for (const row of rows) {
      const prev = result.get(row.binId) ?? { hasAllocated: false, hasExpected: false };
      result.set(row.binId, {
        hasAllocated: prev.hasAllocated || row.allocated > 0,
        hasExpected: prev.hasExpected || row.expected > 0,
      });
    }
    return result;
  }

  async evaluateAuditAdvisoryWarningsInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
    countedSkuIds: readonly string[],
  ): Promise<{
    readonly exceedsBinMaxWeight: boolean;
    readonly staticBinPrimarySkuMismatch: boolean;
  }> {
    const [binRow] = await transaction
      .select({ storageMode: bins.storageMode, maxWeightKg: bins.maxWeightKg })
      .from(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .limit(1);
    if (!binRow) {
      return { exceedsBinMaxWeight: false, staticBinPrimarySkuMismatch: false };
    }
    let staticBinPrimarySkuMismatch = false;
    if (binRow.storageMode === "static" && countedSkuIds.length > 0) {
      const rules = await transaction
        .select({ skuId: putawayRules.skuId })
        .from(putawayRules)
        .where(
          and(
            eq(putawayRules.warehouseId, warehouseId),
            eq(putawayRules.ruleKind, "static_bin"),
            eq(putawayRules.staticBinId, binId),
            eq(putawayRules.isActive, true),
          ),
        );
      const allowedSkuIds = new Set(
        rules.map((r) => r.skuId).filter((id): id is string => Boolean(id)),
      );
      if (allowedSkuIds.size > 0 && countedSkuIds.some((id) => !allowedSkuIds.has(id))) {
        staticBinPrimarySkuMismatch = true;
      }
    }
    return {
      exceedsBinMaxWeight: false,
      staticBinPrimarySkuMismatch,
    };
  }
}
