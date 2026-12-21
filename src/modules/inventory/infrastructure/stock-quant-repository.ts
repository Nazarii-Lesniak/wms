import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import { batches, bins, skus, stockQuants, zones } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import {
  type FefoFifoCandidateQuant,
  type PutawayCandidateBin,
  type PutawayStorageMode,
  type PutawayZoneType,
  type QualityStatus,
  type QuantLocationType,
  type StockQuantLockKey,
  sortAndDeduplicateLockKeys,
} from "../domain";
import { type StockQuantEntity, toDrizzleTransaction } from "./types";

function parseNullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapStockQuantRecord(record: typeof stockQuants.$inferSelect): StockQuantEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    locationType: record.locationType as QuantLocationType,
    locationId: record.locationId,
    skuId: record.skuId,
    batchId: record.batchId,
    qualityStatus: record.qualityStatus as QualityStatus,
    quantityOnHand: record.quantityOnHand,
    quantityAllocated: record.quantityAllocated,
    quantityAvailable: Math.max(0, record.quantityOnHand - record.quantityAllocated),
    quantityExpected: record.quantityExpected,
    earliestReceiptAt: record.earliestReceiptAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function buildCanonicalStockQuantLockSql(params: {
  readonly warehouseId: string;
  readonly keys: readonly StockQuantLockKey[];
}): SQL {
  const sortedKeys = sortAndDeduplicateLockKeys(params.keys);
  const predicates = sortedKeys.map((key) =>
    key.batchId === null
      ? sql`(location_type = ${key.locationType} AND location_id = ${key.locationId} AND sku_id = ${key.skuId} AND batch_id IS NULL AND quality_status = ${key.qualityStatus})`
      : sql`(location_type = ${key.locationType} AND location_id = ${key.locationId} AND sku_id = ${key.skuId} AND batch_id = ${key.batchId} AND quality_status = ${key.qualityStatus})`,
  );

  const combinedPredicate = predicates.reduce(
    (accumulator, current) => sql`${accumulator} OR ${current}`,
  );

  return sql`
    SELECT
      id,
      warehouse_id,
      location_type,
      location_id,
      sku_id,
      batch_id,
      quality_status,
      quantity_on_hand,
      quantity_allocated,
      quantity_expected,
      earliest_receipt_at,
      created_at,
      updated_at
    FROM stock_quants
    WHERE warehouse_id = ${params.warehouseId}
      AND (${combinedPredicate})
    ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE
  `;
}

interface RawStockQuantRow {
  readonly id: string;
  readonly warehouse_id: string;
  readonly location_type: string;
  readonly location_id: string;
  readonly sku_id: string;
  readonly batch_id: string | null;
  readonly quality_status: string;
  readonly quantity_on_hand: number;
  readonly quantity_allocated: number;
  readonly quantity_expected: number;
  readonly earliest_receipt_at: Date | string | null;
  readonly created_at: Date | string;
  readonly updated_at: Date | string;
}

function mapRawStockQuantRow(row: RawStockQuantRow): StockQuantEntity {
  return {
    id: row.id,
    warehouseId: row.warehouse_id,
    locationType: row.location_type as QuantLocationType,
    locationId: row.location_id,
    skuId: row.sku_id,
    batchId: row.batch_id,
    qualityStatus: row.quality_status as QualityStatus,
    quantityOnHand: Number(row.quantity_on_hand),
    quantityAllocated: Number(row.quantity_allocated),
    quantityAvailable: Math.max(0, Number(row.quantity_on_hand) - Number(row.quantity_allocated)),
    quantityExpected: Number(row.quantity_expected),
    earliestReceiptAt: row.earliest_receipt_at === null ? null : new Date(row.earliest_receipt_at),
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export class StockQuantRepository {
  async ensureAndLockQuantsInTx(
    transaction: unknown,
    warehouseId: string,
    keys: readonly StockQuantLockKey[],
  ): Promise<readonly StockQuantEntity[]> {
    const sortedKeys = sortAndDeduplicateLockKeys(keys);
    if (sortedKeys.length === 0) {
      return [];
    }

    const tx = toDrizzleTransaction(transaction);
    await tx
      .insert(stockQuants)
      .values(
        sortedKeys.map((key) => ({
          id: generateUuidV7(),
          warehouseId,
          locationType: key.locationType,
          locationId: key.locationId,
          skuId: key.skuId,
          batchId: key.batchId,
          qualityStatus: key.qualityStatus,
          quantityOnHand: 0,
          quantityAllocated: 0,
          quantityExpected: 0,
          earliestReceiptAt: null,
        })),
      )
      .onConflictDoNothing();

    const lockResult = await tx.execute(
      buildCanonicalStockQuantLockSql({ warehouseId, keys: sortedKeys }),
    );
    const rows = (lockResult as unknown as { readonly rows: readonly RawStockQuantRow[] }).rows;
    return rows.map(mapRawStockQuantRow);
  }

  async lockQuantByNaturalKeyIfExistsInTx(
    transaction: unknown,
    warehouseId: string,
    key: StockQuantLockKey,
  ): Promise<StockQuantEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const batchCondition =
      key.batchId === null ? sql`batch_id IS NULL` : eq(stockQuants.batchId, key.batchId);
    const rows = await tx
      .select()
      .from(stockQuants)
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, key.locationType),
          eq(stockQuants.locationId, key.locationId),
          eq(stockQuants.skuId, key.skuId),
          batchCondition,
          eq(stockQuants.qualityStatus, key.qualityStatus),
        ),
      )
      .for("update");
    const row = rows[0];
    return row ? mapStockQuantRecord(row) : null;
  }

  async updateQuantBalancesInTx(
    transaction: unknown,
    warehouseId: string,
    quantId: string,
    patch: {
      readonly quantityOnHand: number;
      readonly quantityAllocated: number;
      readonly quantityExpected: number;
      readonly earliestReceiptAt: Date | null;
    },
  ): Promise<StockQuantEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(stockQuants)
      .set({
        quantityOnHand: patch.quantityOnHand,
        quantityAllocated: patch.quantityAllocated,
        quantityExpected: patch.quantityExpected,
        earliestReceiptAt: patch.earliestReceiptAt,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(stockQuants.warehouseId, warehouseId), eq(stockQuants.id, quantId)))
      .returning();
    const updated = rows[0];
    if (!updated) {
      throw new Error(`StockQuant ${quantId} not found during update.`);
    }
    return mapStockQuantRecord(updated);
  }

  async listFefoCandidatesInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<readonly FefoFifoCandidateQuant[]> {
    const tx = toDrizzleTransaction(transaction);
    const result = await tx.execute(sql`
      SELECT
        sq.location_id AS bin_id,
        b.canonical_address,
        b.pick_sequence,
        z.zone_type,
        b.is_active AS is_bin_active,
        b.is_frozen AS is_bin_frozen,
        sq.sku_id,
        sq.batch_id,
        sq.quality_status,
        sq.quantity_on_hand,
        sq.quantity_allocated,
        sq.earliest_receipt_at,
        bt.expiry_date AS batch_expiry_date,
        COALESCE(bt.is_held, FALSE) AS is_batch_held
      FROM stock_quants sq
      INNER JOIN bins b
        ON b.warehouse_id = sq.warehouse_id
       AND b.id = sq.location_id
      INNER JOIN zones z
        ON z.warehouse_id = b.warehouse_id
       AND z.id = b.zone_id
      LEFT JOIN batches bt
        ON bt.warehouse_id = sq.warehouse_id
       AND bt.id = sq.batch_id
      WHERE sq.warehouse_id = ${warehouseId}
        AND sq.location_type = 'bin'
        AND sq.sku_id = ${skuId}
        AND sq.quantity_on_hand > 0
      ORDER BY sq.location_id ASC, sq.location_type ASC, sq.sku_id ASC, sq.batch_id ASC NULLS FIRST, sq.quality_status ASC
      FOR UPDATE OF sq
    `);

    const rows = (
      result as unknown as {
        readonly rows: readonly {
          readonly bin_id: string;
          readonly canonical_address: string;
          readonly pick_sequence: number | null;
          readonly zone_type: string;
          readonly is_bin_active: boolean;
          readonly is_bin_frozen: boolean;
          readonly sku_id: string;
          readonly batch_id: string | null;
          readonly quality_status: string;
          readonly quantity_on_hand: number;
          readonly quantity_allocated: number;
          readonly earliest_receipt_at: Date | string | null;
          readonly batch_expiry_date: string | null;
          readonly is_batch_held: boolean;
        }[];
      }
    ).rows;

    return rows.map((row) => ({
      binId: row.bin_id,
      canonicalAddress: row.canonical_address,
      pickSequence: row.pick_sequence === null ? null : Number(row.pick_sequence),
      zoneType: row.zone_type as PutawayZoneType,
      isBinActive: Boolean(row.is_bin_active),
      isBinFrozen: Boolean(row.is_bin_frozen),
      skuId: row.sku_id,
      batchId: row.batch_id,
      qualityStatus: row.quality_status as QualityStatus,
      quantityOnHand: Number(row.quantity_on_hand),
      quantityAllocated: Number(row.quantity_allocated),
      earliestReceiptAt:
        row.earliest_receipt_at === null ? null : new Date(row.earliest_receipt_at),
      batchExpiryDate: row.batch_expiry_date,
      isBatchHeld: Boolean(row.is_batch_held),
    }));
  }

  async listFefoCandidatesReadOnly(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<readonly FefoFifoCandidateQuant[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({
        binId: stockQuants.locationId,
        canonicalAddress: bins.canonicalAddress,
        pickSequence: bins.pickSequence,
        zoneType: zones.zoneType,
        isBinActive: bins.isActive,
        isBinFrozen: bins.isFrozen,
        skuId: stockQuants.skuId,
        batchId: stockQuants.batchId,
        qualityStatus: stockQuants.qualityStatus,
        quantityOnHand: stockQuants.quantityOnHand,
        quantityAllocated: stockQuants.quantityAllocated,
        earliestReceiptAt: stockQuants.earliestReceiptAt,
        batchExpiryDate: batches.expiryDate,
        isBatchHeld: batches.isHeld,
      })
      .from(stockQuants)
      .innerJoin(
        bins,
        and(eq(bins.warehouseId, stockQuants.warehouseId), eq(bins.id, stockQuants.locationId)),
      )
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .leftJoin(
        batches,
        and(eq(batches.warehouseId, stockQuants.warehouseId), eq(batches.id, stockQuants.batchId)),
      )
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "bin"),
          eq(stockQuants.skuId, skuId),
          sql`${stockQuants.quantityOnHand} > 0`,
        ),
      );

    return rows.map((row) => ({
      binId: row.binId,
      canonicalAddress: row.canonicalAddress,
      pickSequence: row.pickSequence,
      zoneType: row.zoneType as PutawayZoneType,
      isBinActive: row.isBinActive,
      isBinFrozen: row.isBinFrozen,
      skuId: row.skuId,
      batchId: row.batchId,
      qualityStatus: row.qualityStatus as QualityStatus,
      quantityOnHand: row.quantityOnHand,
      quantityAllocated: row.quantityAllocated,
      earliestReceiptAt: row.earliestReceiptAt,
      batchExpiryDate: row.batchExpiryDate,
      isBatchHeld: row.isBatchHeld ?? false,
    }));
  }

  async listBinOccupancySummariesInTx(
    transaction: unknown,
    warehouseId: string,
    binIds?: readonly string[],
  ): Promise<
    ReadonlyMap<
      string,
      {
        readonly existingWeightKg: number;
        readonly hasUnweighedStock: boolean;
        readonly existingSkuIds: readonly string[];
        readonly existingBatchIds: readonly string[];
      }
    >
  > {
    if (binIds && binIds.length === 0) {
      return new Map();
    }

    const tx = toDrizzleTransaction(transaction);
    const conditions = [
      eq(stockQuants.warehouseId, warehouseId),
      eq(stockQuants.locationType, "bin"),
      sql`(${stockQuants.quantityOnHand} > 0 OR ${stockQuants.quantityExpected} > 0)`,
    ];
    if (binIds) {
      conditions.push(inArray(stockQuants.locationId, [...binIds]));
    }

    const rows = await tx
      .select({
        locationId: stockQuants.locationId,
        skuId: stockQuants.skuId,
        batchId: stockQuants.batchId,
        quantityOnHand: stockQuants.quantityOnHand,
        quantityExpected: stockQuants.quantityExpected,
        skuWeightKg: skus.weightKg,
      })
      .from(stockQuants)
      .innerJoin(
        skus,
        and(eq(skus.warehouseId, stockQuants.warehouseId), eq(skus.id, stockQuants.skuId)),
      )
      .where(and(...conditions));

    const summary = new Map<
      string,
      {
        weightMicroGrams: number;
        hasUnweighedStock: boolean;
        skuIds: Set<string>;
        batchIds: Set<string>;
      }
    >();

    for (const row of rows) {
      const entry = summary.get(row.locationId) ?? {
        weightMicroGrams: 0,
        hasUnweighedStock: false,
        skuIds: new Set<string>(),
        batchIds: new Set<string>(),
      };
      const units = row.quantityOnHand + row.quantityExpected;
      if (units > 0) {
        entry.skuIds.add(row.skuId);
        if (row.batchId !== null) {
          entry.batchIds.add(row.batchId);
        }
        const weight = parseNullableNumber(row.skuWeightKg);
        if (weight !== null) {
          entry.weightMicroGrams += Math.round(weight * 1_000_000) * units;
        } else {
          entry.hasUnweighedStock = true;
        }
      }
      summary.set(row.locationId, entry);
    }

    const result = new Map<
      string,
      {
        readonly existingWeightKg: number;
        readonly hasUnweighedStock: boolean;
        readonly existingSkuIds: readonly string[];
        readonly existingBatchIds: readonly string[];
      }
    >();
    for (const [binId, value] of summary.entries()) {
      result.set(binId, {
        existingWeightKg: value.weightMicroGrams / 1_000_000,
        hasUnweighedStock: value.hasUnweighedStock,
        existingSkuIds: [...value.skuIds],
        existingBatchIds: [...value.batchIds],
      });
    }
    return result;
  }

  async listPutawayCandidateBinsInTx(
    transaction: unknown,
    warehouseId: string,
  ): Promise<readonly PutawayCandidateBin[]> {
    const tx = toDrizzleTransaction(transaction);
    const binRows = await tx
      .select({
        id: bins.id,
        zoneId: bins.zoneId,
        zoneType: zones.zoneType,
        canonicalAddress: bins.canonicalAddress,
        tierLevel: bins.tierLevel,
        storageMode: bins.storageMode,
        pickSequence: bins.pickSequence,
        maxWeightKg: bins.maxWeightKg,
        maxLengthCm: bins.maxLengthCm,
        maxWidthCm: bins.maxWidthCm,
        maxHeightCm: bins.maxHeightCm,
        isActive: bins.isActive,
        isFrozen: bins.isFrozen,
      })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(
        and(eq(bins.warehouseId, warehouseId), eq(bins.isActive, true), eq(bins.isFrozen, false)),
      );

    const occupancy = await this.listBinOccupancySummariesInTx(
      tx,
      warehouseId,
      binRows.map((row) => row.id),
    );

    return binRows.map((row) => {
      const binOccupancy = occupancy.get(row.id);
      return {
        id: row.id,
        zoneId: row.zoneId,
        zoneType: row.zoneType as PutawayZoneType,
        canonicalAddress: row.canonicalAddress,
        tierLevel: row.tierLevel,
        storageMode: row.storageMode as PutawayStorageMode,
        pickSequence: row.pickSequence,
        maxWeightKg: parseNullableNumber(row.maxWeightKg),
        maxLengthCm: parseNullableNumber(row.maxLengthCm),
        maxWidthCm: parseNullableNumber(row.maxWidthCm),
        maxHeightCm: parseNullableNumber(row.maxHeightCm),
        isActive: row.isActive,
        isFrozen: row.isFrozen,
        existingWeightKg: binOccupancy?.existingWeightKg ?? 0,
        hasUnweighedStock: binOccupancy?.hasUnweighedStock ?? false,
        existingSkuIds: binOccupancy?.existingSkuIds ?? [],
        existingBatchIds: binOccupancy?.existingBatchIds ?? [],
      };
    });
  }

  async hasActiveStockForBinInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: stockQuants.id })
      .from(stockQuants)
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "bin"),
          eq(stockQuants.locationId, binId),
          or(
            sql`${stockQuants.quantityOnHand} > 0`,
            sql`${stockQuants.quantityAllocated} > 0`,
            sql`${stockQuants.quantityExpected} > 0`,
          ),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async hasActiveStockForSkuInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: stockQuants.id })
      .from(stockQuants)
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.skuId, skuId),
          or(
            sql`${stockQuants.quantityOnHand} > 0`,
            sql`${stockQuants.quantityAllocated} > 0`,
            sql`${stockQuants.quantityExpected} > 0`,
          ),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async getBinLoadTotalsInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<{
    readonly existingWeightKg: number;
    readonly hasUnweighedStock: boolean;
  }> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({
        quantityOnHand: stockQuants.quantityOnHand,
        quantityExpected: stockQuants.quantityExpected,
        skuWeightKg: skus.weightKg,
      })
      .from(stockQuants)
      .innerJoin(
        skus,
        and(eq(skus.warehouseId, stockQuants.warehouseId), eq(skus.id, stockQuants.skuId)),
      )
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "bin"),
          eq(stockQuants.locationId, binId),
          sql`(${stockQuants.quantityOnHand} > 0 OR ${stockQuants.quantityExpected} > 0)`,
        ),
      );

    let totalMicroGrams = 0;
    let hasUnweighedStock = false;
    for (const row of rows) {
      const units = row.quantityOnHand + row.quantityExpected;
      if (units <= 0) {
        continue;
      }
      const weight = parseNullableNumber(row.skuWeightKg);
      if (weight === null) {
        hasUnweighedStock = true;
      } else {
        totalMicroGrams += Math.round(weight * 1_000_000) * units;
      }
    }
    return {
      existingWeightKg: totalMicroGrams / 1_000_000,
      hasUnweighedStock,
    };
  }

  async listPhysicalBinsHoldingSkuInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<
    readonly {
      readonly binId: string;
      readonly canonicalAddress: string;
      readonly maxWeightKg: number | null;
      readonly maxLengthCm: number | null;
      readonly maxWidthCm: number | null;
      readonly maxHeightCm: number | null;
      readonly skuQuantityInBin: number;
    }[]
  > {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({
        binId: bins.id,
        canonicalAddress: bins.canonicalAddress,
        maxWeightKg: bins.maxWeightKg,
        maxLengthCm: bins.maxLengthCm,
        maxWidthCm: bins.maxWidthCm,
        maxHeightCm: bins.maxHeightCm,
        quantityOnHand: stockQuants.quantityOnHand,
        quantityExpected: stockQuants.quantityExpected,
      })
      .from(stockQuants)
      .innerJoin(
        bins,
        and(eq(bins.warehouseId, stockQuants.warehouseId), eq(bins.id, stockQuants.locationId)),
      )
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "bin"),
          eq(stockQuants.skuId, skuId),
          sql`(${stockQuants.quantityOnHand} > 0 OR ${stockQuants.quantityExpected} > 0)`,
        ),
      );

    const grouped = new Map<
      string,
      {
        binId: string;
        canonicalAddress: string;
        maxWeightKg: number | null;
        maxLengthCm: number | null;
        maxWidthCm: number | null;
        maxHeightCm: number | null;
        skuQuantityInBin: number;
      }
    >();

    for (const row of rows) {
      const existing = grouped.get(row.binId);
      const units = row.quantityOnHand + row.quantityExpected;
      if (existing) {
        existing.skuQuantityInBin += units;
      } else {
        grouped.set(row.binId, {
          binId: row.binId,
          canonicalAddress: row.canonicalAddress,
          maxWeightKg: parseNullableNumber(row.maxWeightKg),
          maxLengthCm: parseNullableNumber(row.maxLengthCm),
          maxWidthCm: parseNullableNumber(row.maxWidthCm),
          maxHeightCm: parseNullableNumber(row.maxHeightCm),
          skuQuantityInBin: units,
        });
      }
    }

    return [...grouped.values()];
  }

  async getBatchAllocationAndStockCountsInTx(
    transaction: unknown,
    warehouseId: string,
    batchId: string,
  ): Promise<{ readonly activeAllocationsCount: number; readonly hasStockOrExpected: boolean }> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({
        quantityOnHand: stockQuants.quantityOnHand,
        quantityAllocated: stockQuants.quantityAllocated,
        quantityExpected: stockQuants.quantityExpected,
      })
      .from(stockQuants)
      .where(and(eq(stockQuants.warehouseId, warehouseId), eq(stockQuants.batchId, batchId)));

    let activeAllocationsCount = 0;
    let hasStockOrExpected = false;
    for (const row of rows) {
      if (row.quantityAllocated > 0) {
        activeAllocationsCount += row.quantityAllocated;
      }
      if (row.quantityOnHand > 0 || row.quantityAllocated > 0 || row.quantityExpected > 0) {
        hasStockOrExpected = true;
      }
    }
    return { activeAllocationsCount, hasStockOrExpected };
  }

  async hasNonEmptyCartInTx(
    transaction: unknown,
    warehouseId: string,
    userId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: stockQuants.id })
      .from(stockQuants)
      .where(
        and(
          eq(stockQuants.warehouseId, warehouseId),
          eq(stockQuants.locationType, "cart_user"),
          eq(stockQuants.locationId, userId),
          sql`${stockQuants.quantityOnHand} > 0`,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }
}
