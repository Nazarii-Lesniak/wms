import { and, asc, count, eq, type SQL, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import {
  batches,
  catalogBarcodes,
  type SkuRecord,
  skuCategories,
  skuPackaging,
  skus,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import { type BaseUom, normalizeCatalogSearchBarcode } from "../domain";
import type {
  DirectoryCursorPage,
  SkuDirectoryFilters,
  SkuDirectoryItemEntity,
  SkuEntity,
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

function mapSkuRecord(record: SkuRecord): SkuEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    categoryId: record.categoryId,
    skuCode: record.skuCode,
    name: record.name,
    description: record.description,
    baseUom: record.baseUom as BaseUom,
    barcode: record.barcode,
    weightKg: parseNullableMetricNumber(record.weightKg),
    lengthCm: parseNullableMetricNumber(record.lengthCm),
    widthCm: parseNullableMetricNumber(record.widthCm),
    heightCm: parseNullableMetricNumber(record.heightCm),
    trackBatches: record.trackBatches,
    requiresExpiry: record.requiresExpiry,
    thumbnailKey: record.thumbnailKey,
    isActive: record.isActive,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function buildSkuDirectoryCursorCondition(anchor: {
  readonly skuCode: string;
  readonly id: string;
}): SQL {
  return sql`(${skus.skuCode} > ${anchor.skuCode} OR (${skus.skuCode} = ${anchor.skuCode} AND ${skus.id} > ${anchor.id}))`;
}

export class SkuRepository {
  async listDirectory(
    warehouseId: string,
    filters: SkuDirectoryFilters,
  ): Promise<DirectoryCursorPage<SkuDirectoryItemEntity>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(filters.limit, 100));
    const conditions: SQL[] = [eq(skus.warehouseId, warehouseId)];

    if (filters.categoryId) {
      conditions.push(eq(skus.categoryId, filters.categoryId));
    }
    if (filters.isActive !== undefined) {
      conditions.push(eq(skus.isActive, filters.isActive));
    }
    if (filters.trackBatches !== undefined) {
      conditions.push(eq(skus.trackBatches, filters.trackBatches));
    }
    if (filters.isHeld === true) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM batches b
          WHERE b.warehouse_id = ${skus.warehouseId}
            AND b.sku_id = ${skus.id}
            AND b.is_held = TRUE
        )`,
      );
    } else if (filters.isHeld === false) {
      conditions.push(
        sql`NOT EXISTS (
          SELECT 1 FROM batches b
          WHERE b.warehouse_id = ${skus.warehouseId}
            AND b.sku_id = ${skus.id}
            AND b.is_held = TRUE
        )`,
      );
    }

    if (filters.search && filters.search.trim().length > 0) {
      const escapedName = escapeLikePattern(filters.search.trim());
      const escapedNormalized = escapeLikePattern(normalizeCatalogSearchBarcode(filters.search));
      conditions.push(
        sql`(
          ${skus.skuCode} ILIKE ${`%${escapedNormalized}%`} ESCAPE '\\'
          OR ${skus.name} ILIKE ${`%${escapedName}%`} ESCAPE '\\'
          OR ${skus.barcode} ILIKE ${`%${escapedNormalized}%`} ESCAPE '\\'
          OR EXISTS (
            SELECT 1 FROM sku_packaging sp
            WHERE sp.warehouse_id = ${skus.warehouseId}
              AND sp.sku_id = ${skus.id}
              AND sp.barcode ILIKE ${`%${escapedNormalized}%`} ESCAPE '\\'
          )
          OR EXISTS (
            SELECT 1 FROM batches b
            WHERE b.warehouse_id = ${skus.warehouseId}
              AND b.sku_id = ${skus.id}
              AND b.batch_number ILIKE ${`%${escapedNormalized}%`} ESCAPE '\\'
          )
        )`,
      );
    }

    if (filters.after) {
      const anchorRows = await database
        .select({ id: skus.id, skuCode: skus.skuCode })
        .from(skus)
        .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, filters.after)))
        .limit(1);
      const anchor = anchorRows[0];
      if (anchor) {
        conditions.push(buildSkuDirectoryCursorCondition(anchor));
      }
    }

    const packagingCountExpr = sql<number>`(
      SELECT COUNT(*)::int FROM sku_packaging sp
      WHERE sp.warehouse_id = ${skus.warehouseId} AND sp.sku_id = ${skus.id}
    )`;
    const activeBatchCountExpr = sql<number>`(
      SELECT COUNT(*)::int FROM batches b
      WHERE b.warehouse_id = ${skus.warehouseId} AND b.sku_id = ${skus.id}
    )`;
    const heldBatchCountExpr = sql<number>`(
      SELECT COUNT(*)::int FROM batches b
      WHERE b.warehouse_id = ${skus.warehouseId} AND b.sku_id = ${skus.id} AND b.is_held = TRUE
    )`;

    const rows = await database
      .select({
        sku: skus,
        categoryName: skuCategories.name,
        packagingCount: packagingCountExpr,
        activeBatchCount: activeBatchCountExpr,
        heldBatchCount: heldBatchCountExpr,
      })
      .from(skus)
      .leftJoin(
        skuCategories,
        and(eq(skuCategories.warehouseId, skus.warehouseId), eq(skuCategories.id, skus.categoryId)),
      )
      .where(and(...conditions))
      .orderBy(asc(skus.skuCode), asc(skus.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
    const items: SkuDirectoryItemEntity[] = sliced.map((row) => ({
      ...mapSkuRecord(row.sku),
      categoryName: row.categoryName ?? null,
      packagingCount: Number(row.packagingCount ?? 0),
      activeBatchCount: Number(row.activeBatchCount ?? 0),
      heldBatchCount: Number(row.heldBatchCount ?? 0),
    }));

    return {
      items,
      hasNext,
      hasPrev: Boolean(filters.after),
      nextCursor: hasNext ? (items[items.length - 1]?.id ?? null) : null,
    };
  }

  async findByIdReadOnly(
    warehouseId: string,
    skuId: string,
  ): Promise<{ readonly sku: SkuEntity; readonly categoryName: string | null } | null> {
    const database = getDatabase();
    const rows = await database
      .select({
        sku: skus,
        categoryName: skuCategories.name,
      })
      .from(skus)
      .leftJoin(
        skuCategories,
        and(eq(skuCategories.warehouseId, skus.warehouseId), eq(skuCategories.id, skus.categoryId)),
      )
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      sku: mapSkuRecord(row.sku),
      categoryName: row.categoryName ?? null,
    };
  }

  async findByIdInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
  ): Promise<SkuEntity | null> {
    const rows = await transaction
      .select()
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .limit(1);
    return rows[0] ? mapSkuRecord(rows[0]) : null;
  }

  async findByIdInTxForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
  ): Promise<SkuEntity | null> {
    const rows = await transaction
      .select()
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .for("update");
    return rows[0] ? mapSkuRecord(rows[0]) : null;
  }

  async countActiveSkusReadOnly(warehouseId: string): Promise<number> {
    const database = getDatabase();
    const rows = await database
      .select({ total: count() })
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.isActive, true)));
    return Number(rows[0]?.total ?? 0);
  }

  async countActiveSkusInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.isActive, true)));
    return Number(rows[0]?.total ?? 0);
  }

  async existsBySkuCodeInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuCode: string,
    excludeSkuId?: string,
  ): Promise<boolean> {
    const rows = await transaction
      .select({ id: skus.id })
      .from(skus)
      .where(
        and(
          eq(skus.warehouseId, warehouseId),
          eq(skus.skuCode, skuCode),
          excludeSkuId ? sql`${skus.id} <> ${excludeSkuId}` : undefined,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async existsCatalogBarcodeInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    normalizedBarcode: string,
    excludeTarget?: { readonly skuId?: string; readonly skuPackagingId?: string },
  ): Promise<boolean> {
    const rows = await transaction
      .select({ id: catalogBarcodes.id })
      .from(catalogBarcodes)
      .where(
        and(
          eq(catalogBarcodes.warehouseId, warehouseId),
          eq(catalogBarcodes.normalizedBarcode, normalizedBarcode),
          excludeTarget?.skuId
            ? sql`(${catalogBarcodes.skuId} IS NULL OR ${catalogBarcodes.skuId} <> ${excludeTarget.skuId})`
            : undefined,
          excludeTarget?.skuPackagingId
            ? sql`(${catalogBarcodes.skuPackagingId} IS NULL OR ${catalogBarcodes.skuPackagingId} <> ${excludeTarget.skuPackagingId})`
            : undefined,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async syncSkuBarcodeInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
    normalizedBarcode: string | null,
  ): Promise<void> {
    await transaction
      .delete(catalogBarcodes)
      .where(and(eq(catalogBarcodes.warehouseId, warehouseId), eq(catalogBarcodes.skuId, skuId)));

    if (normalizedBarcode) {
      await transaction.insert(catalogBarcodes).values({
        id: generateUuidV7(),
        warehouseId,
        normalizedBarcode,
        skuId,
        skuPackagingId: null,
      });
    }
  }

  async getChildCountsInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
  ): Promise<{ readonly packagingCount: number; readonly batchCount: number }> {
    const [packagingRows, batchRows] = await Promise.all([
      transaction
        .select({ total: count() })
        .from(skuPackaging)
        .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.skuId, skuId))),
      transaction
        .select({ total: count() })
        .from(batches)
        .where(and(eq(batches.warehouseId, warehouseId), eq(batches.skuId, skuId))),
    ]);

    return {
      packagingCount: Number(packagingRows[0]?.total ?? 0),
      batchCount: Number(batchRows[0]?.total ?? 0),
    };
  }

  async insertSku(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly categoryId: string | null;
      readonly skuCode: string;
      readonly name: string;
      readonly description: string | null;
      readonly baseUom: BaseUom;
      readonly barcode: string | null;
      readonly weightKg: string | null;
      readonly lengthCm: string | null;
      readonly widthCm: string | null;
      readonly heightCm: string | null;
      readonly trackBatches: boolean;
      readonly requiresExpiry: boolean;
      readonly thumbnailKey: string | null;
    },
  ): Promise<SkuEntity> {
    const rows = await transaction
      .insert(skus)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        categoryId: input.categoryId,
        skuCode: input.skuCode,
        name: input.name,
        description: input.description,
        baseUom: input.baseUom,
        barcode: input.barcode,
        weightKg: input.weightKg,
        lengthCm: input.lengthCm,
        widthCm: input.widthCm,
        heightCm: input.heightCm,
        trackBatches: input.trackBatches,
        requiresExpiry: input.requiresExpiry,
        thumbnailKey: input.thumbnailKey,
        isActive: true,
      })
      .returning();

    const inserted = rows[0];
    if (!inserted) {
      throw new Error("Failed to insert SKU.");
    }
    await this.syncSkuBarcodeInTx(transaction, input.warehouseId, inserted.id, input.barcode);
    return mapSkuRecord(inserted);
  }

  async updateSku(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
    input: {
      readonly categoryId: string | null;
      readonly name: string;
      readonly description: string | null;
      readonly baseUom: BaseUom;
      readonly barcode: string | null;
      readonly weightKg: string | null;
      readonly lengthCm: string | null;
      readonly widthCm: string | null;
      readonly heightCm: string | null;
      readonly trackBatches: boolean;
      readonly requiresExpiry: boolean;
      readonly thumbnailKey: string | null;
    },
  ): Promise<SkuEntity | null> {
    const rows = await transaction
      .update(skus)
      .set({
        categoryId: input.categoryId,
        name: input.name,
        description: input.description,
        baseUom: input.baseUom,
        barcode: input.barcode,
        weightKg: input.weightKg,
        lengthCm: input.lengthCm,
        widthCm: input.widthCm,
        heightCm: input.heightCm,
        trackBatches: input.trackBatches,
        requiresExpiry: input.requiresExpiry,
        thumbnailKey: input.thumbnailKey,
        updatedAt: new Date(),
      })
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .returning();

    const updated = rows[0];
    if (!updated) {
      return null;
    }
    await this.syncSkuBarcodeInTx(transaction, warehouseId, updated.id, input.barcode);
    return mapSkuRecord(updated);
  }

  async updateSkuActiveState(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
    isActive: boolean,
  ): Promise<SkuEntity | null> {
    const rows = await transaction
      .update(skus)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .returning();
    return rows[0] ? mapSkuRecord(rows[0]) : null;
  }

  async deleteSku(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .delete(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .returning({ id: skus.id });
    return rows.length > 0;
  }
}
