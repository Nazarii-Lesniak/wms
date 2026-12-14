import { and, asc, count, eq, inArray, type SQL, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { type BinRecord, bins, zones } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { StorageMode, ZoneType } from "../domain";
import type {
  BinDirectoryFilters,
  BinEntity,
  BinSummaryEntity,
  DirectoryCursorPage,
} from "./types";

export function escapeLikePattern(rawSearch: string): string {
  return rawSearch.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

export function parseNullableMetricNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const numeric = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(numeric) ? numeric : null;
}

function formatNullableMetricForDb(value: number | null): string | null {
  return value === null ? null : value.toFixed(2);
}

function mapBinRecord(record: BinRecord): BinEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    zoneId: record.zoneId,
    aisle: record.aisle,
    rack: record.rack,
    tier: record.tier,
    slot: record.slot,
    canonicalAddress: record.canonicalAddress,
    tierLevel: record.tierLevel,
    storageMode: record.storageMode as StorageMode,
    pickSequence: record.pickSequence,
    maxWeightKg: parseNullableMetricNumber(record.maxWeightKg),
    maxLengthCm: parseNullableMetricNumber(record.maxLengthCm),
    maxWidthCm: parseNullableMetricNumber(record.maxWidthCm),
    maxHeightCm: parseNullableMetricNumber(record.maxHeightCm),
    isActive: record.isActive,
    isFrozen: record.isFrozen,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function buildDirectoryKeysetCursorCondition(anchor: {
  readonly pickSequence: number | null;
  readonly canonicalAddress: string;
  readonly id: string;
}): SQL {
  if (anchor.pickSequence === null) {
    return sql`(${bins.pickSequence} IS NULL AND (${bins.canonicalAddress} > ${anchor.canonicalAddress} OR (${bins.canonicalAddress} = ${anchor.canonicalAddress} AND ${bins.id} > ${anchor.id})))`;
  }
  return sql`(
    ${bins.pickSequence} IS NULL
    OR ${bins.pickSequence} > ${anchor.pickSequence}
    OR (${bins.pickSequence} = ${anchor.pickSequence} AND (${bins.canonicalAddress} > ${anchor.canonicalAddress} OR (${bins.canonicalAddress} = ${anchor.canonicalAddress} AND ${bins.id} > ${anchor.id})))
  )`;
}

export class BinRepository {
  async listDirectory(
    warehouseId: string,
    filters: BinDirectoryFilters,
  ): Promise<DirectoryCursorPage<BinSummaryEntity>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(filters.limit, 100));
    const conditions: SQL[] = [eq(bins.warehouseId, warehouseId)];

    if (filters.zoneId) {
      conditions.push(eq(bins.zoneId, filters.zoneId));
    }
    if (filters.zoneType) {
      conditions.push(eq(zones.zoneType, filters.zoneType));
    }
    if (filters.search && filters.search.trim().length > 0) {
      const escaped = escapeLikePattern(filters.search.trim().toUpperCase());
      conditions.push(sql`${bins.canonicalAddress} ILIKE ${`%${escaped}%`} ESCAPE '\\'`);
    }
    if (filters.storageMode) {
      conditions.push(eq(bins.storageMode, filters.storageMode));
    }
    if (filters.isActive !== undefined) {
      conditions.push(eq(bins.isActive, filters.isActive));
    }
    if (filters.isFrozen !== undefined) {
      conditions.push(eq(bins.isFrozen, filters.isFrozen));
    }

    if (filters.after) {
      const anchorRows = await database
        .select({
          id: bins.id,
          pickSequence: bins.pickSequence,
          canonicalAddress: bins.canonicalAddress,
        })
        .from(bins)
        .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, filters.after)))
        .limit(1);
      const anchor = anchorRows[0];
      if (anchor) {
        conditions.push(buildDirectoryKeysetCursorCondition(anchor));
      }
    }

    const latestFreezeReasonExpr = sql<string | null>`
      CASE WHEN ${bins.isFrozen} THEN (
        SELECT bfe.reason_code
        FROM bin_freeze_events AS bfe
        WHERE bfe.warehouse_id = ${bins.warehouseId}
          AND bfe.bin_id = ${bins.id}
          AND bfe.action = 'freeze'
        ORDER BY bfe.created_at DESC, bfe.id DESC
        LIMIT 1
      ) ELSE NULL END
    `;

    const rows = await database
      .select({
        bin: bins,
        zoneCode: zones.code,
        zoneDisplayName: zones.displayName,
        zoneType: zones.zoneType,
        currentFreezeReasonCode: latestFreezeReasonExpr,
      })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(and(...conditions))
      .orderBy(sql`${bins.pickSequence} ASC NULLS LAST`, asc(bins.canonicalAddress), asc(bins.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;

    return {
      items: sliced.map((row) => ({
        ...mapBinRecord(row.bin),
        zoneCode: row.zoneCode,
        zoneDisplayName: row.zoneDisplayName,
        zoneType: row.zoneType as ZoneType,
        currentFreezeReasonCode: row.currentFreezeReasonCode ?? null,
      })),
      hasNext,
      nextCursor: hasNext ? (sliced.at(-1)?.bin.id ?? null) : null,
    };
  }

  async findSummaryById(warehouseId: string, binId: string): Promise<BinSummaryEntity | null> {
    const database = getDatabase();
    const latestFreezeReasonExpr = sql<string | null>`
      CASE WHEN ${bins.isFrozen} THEN (
        SELECT bfe.reason_code
        FROM bin_freeze_events AS bfe
        WHERE bfe.warehouse_id = ${bins.warehouseId}
          AND bfe.bin_id = ${bins.id}
          AND bfe.action = 'freeze'
        ORDER BY bfe.created_at DESC, bfe.id DESC
        LIMIT 1
      ) ELSE NULL END
    `;

    const rows = await database
      .select({
        bin: bins,
        zoneCode: zones.code,
        zoneDisplayName: zones.displayName,
        zoneType: zones.zoneType,
        currentFreezeReasonCode: latestFreezeReasonExpr,
      })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      ...mapBinRecord(row.bin),
      zoneCode: row.zoneCode,
      zoneDisplayName: row.zoneDisplayName,
      zoneType: row.zoneType as ZoneType,
      currentFreezeReasonCode: row.currentFreezeReasonCode ?? null,
    };
  }

  async lockBinForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
  ): Promise<BinEntity | null> {
    const rows = await transaction
      .select()
      .from(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .for("update");
    return rows[0] ? mapBinRecord(rows[0]) : null;
  }

  async findByCanonicalAddressInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    canonicalAddress: string,
  ): Promise<BinEntity | null> {
    const rows = await transaction
      .select()
      .from(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.canonicalAddress, canonicalAddress)))
      .limit(1);
    return rows[0] ? mapBinRecord(rows[0]) : null;
  }

  async existsByCanonicalAddressInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    canonicalAddress: string,
  ): Promise<boolean> {
    const rows = await transaction
      .select({ id: bins.id })
      .from(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.canonicalAddress, canonicalAddress)))
      .limit(1);
    return rows.length > 0;
  }

  async findConflictingAddressesInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    canonicalAddresses: readonly string[],
  ): Promise<readonly string[]> {
    if (canonicalAddresses.length === 0) {
      return [];
    }
    const rows = await transaction
      .select({ canonicalAddress: bins.canonicalAddress })
      .from(bins)
      .where(
        and(
          eq(bins.warehouseId, warehouseId),
          inArray(bins.canonicalAddress, [...canonicalAddresses]),
        ),
      );
    return rows.map((row) => row.canonicalAddress);
  }

  async countActiveBinsInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.isActive, true)));
    return Number(rows[0]?.total ?? 0);
  }

  async countActiveBinsReadOnly(warehouseId: string): Promise<number> {
    const database = getDatabase();
    const rows = await database
      .select({ total: count() })
      .from(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.isActive, true)));
    return Number(rows[0]?.total ?? 0);
  }

  async getMaxPickSequenceInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<number | null> {
    // Scans active + inactive bins intentionally so new sequences never regress (AC-03, AC-05).
    const rows = await transaction
      .select({ maxSequence: sql<number | null>`MAX(${bins.pickSequence})` })
      .from(bins)
      .where(eq(bins.warehouseId, warehouseId));
    const maxVal = rows[0]?.maxSequence;
    return maxVal === null || maxVal === undefined ? null : Number(maxVal);
  }

  async countActiveUnfrozenInZoneTypeInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    zoneType: ZoneType,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(
        and(
          eq(bins.warehouseId, warehouseId),
          eq(zones.zoneType, zoneType),
          eq(bins.isActive, true),
          eq(bins.isFrozen, false),
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async insertBin(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly zoneId: string;
      readonly aisle: string;
      readonly rack: string;
      readonly tier: number;
      readonly slot: string;
      readonly canonicalAddress: string;
      readonly tierLevel: number;
      readonly storageMode: StorageMode;
      readonly pickSequence: number | null;
      readonly maxWeightKg: number | null;
      readonly maxLengthCm: number | null;
      readonly maxWidthCm: number | null;
      readonly maxHeightCm: number | null;
    },
  ): Promise<BinEntity> {
    const inserted = await transaction
      .insert(bins)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        zoneId: input.zoneId,
        aisle: input.aisle,
        rack: input.rack,
        tier: input.tier,
        slot: input.slot,
        canonicalAddress: input.canonicalAddress,
        tierLevel: input.tierLevel,
        storageMode: input.storageMode,
        pickSequence: input.pickSequence,
        maxWeightKg: formatNullableMetricForDb(input.maxWeightKg),
        maxLengthCm: formatNullableMetricForDb(input.maxLengthCm),
        maxWidthCm: formatNullableMetricForDb(input.maxWidthCm),
        maxHeightCm: formatNullableMetricForDb(input.maxHeightCm),
        isActive: true,
        isFrozen: false,
      })
      .returning();
    const record = inserted[0];
    if (!record) {
      throw new Error("Failed to insert bin record.");
    }
    return mapBinRecord(record);
  }

  async insertBinsBatch(
    transaction: DatabaseTransaction,
    inputs: readonly {
      readonly id: string;
      readonly warehouseId: string;
      readonly zoneId: string;
      readonly aisle: string;
      readonly rack: string;
      readonly tier: number;
      readonly slot: string;
      readonly canonicalAddress: string;
      readonly tierLevel: number;
      readonly storageMode: StorageMode;
      readonly pickSequence: number | null;
      readonly maxWeightKg: number | null;
      readonly maxLengthCm: number | null;
      readonly maxWidthCm: number | null;
      readonly maxHeightCm: number | null;
    }[],
  ): Promise<readonly BinEntity[]> {
    if (inputs.length === 0) {
      return [];
    }
    const inserted = await transaction
      .insert(bins)
      .values(
        inputs.map((item) => ({
          id: item.id,
          warehouseId: item.warehouseId,
          zoneId: item.zoneId,
          aisle: item.aisle,
          rack: item.rack,
          tier: item.tier,
          slot: item.slot,
          canonicalAddress: item.canonicalAddress,
          tierLevel: item.tierLevel,
          storageMode: item.storageMode,
          pickSequence: item.pickSequence,
          maxWeightKg: formatNullableMetricForDb(item.maxWeightKg),
          maxLengthCm: formatNullableMetricForDb(item.maxLengthCm),
          maxWidthCm: formatNullableMetricForDb(item.maxWidthCm),
          maxHeightCm: formatNullableMetricForDb(item.maxHeightCm),
          isActive: true,
          isFrozen: false,
        })),
      )
      .returning();
    return inserted.map(mapBinRecord);
  }

  async updateMutableAttributes(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
    input: {
      readonly storageMode: StorageMode;
      readonly pickSequence: number | null;
      readonly maxWeightKg: number | null;
      readonly maxLengthCm: number | null;
      readonly maxWidthCm: number | null;
      readonly maxHeightCm: number | null;
    },
  ): Promise<BinEntity | null> {
    const updated = await transaction
      .update(bins)
      .set({
        storageMode: input.storageMode,
        pickSequence: input.pickSequence,
        maxWeightKg: formatNullableMetricForDb(input.maxWeightKg),
        maxLengthCm: formatNullableMetricForDb(input.maxLengthCm),
        maxWidthCm: formatNullableMetricForDb(input.maxWidthCm),
        maxHeightCm: formatNullableMetricForDb(input.maxHeightCm),
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .returning();
    return updated[0] ? mapBinRecord(updated[0]) : null;
  }

  async updateActiveState(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
    isActive: boolean,
  ): Promise<BinEntity | null> {
    const updated = await transaction
      .update(bins)
      .set({
        isActive,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .returning();
    return updated[0] ? mapBinRecord(updated[0]) : null;
  }

  async updateFrozenState(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
    isFrozen: boolean,
  ): Promise<BinEntity | null> {
    const updated = await transaction
      .update(bins)
      .set({
        isFrozen,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .returning();
    return updated[0] ? mapBinRecord(updated[0]) : null;
  }

  async deleteBin(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
  ): Promise<boolean> {
    const deleted = await transaction
      .delete(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .returning({ id: bins.id });
    return deleted.length > 0;
  }
}
