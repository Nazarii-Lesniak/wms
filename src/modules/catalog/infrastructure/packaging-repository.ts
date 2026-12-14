import { and, asc, eq, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { catalogBarcodes, type SkuPackagingRecord, skuPackaging } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import { parseNullableMetricNumber } from "./sku-repository";
import type { SkuPackagingEntity } from "./types";

function mapPackagingRecord(record: SkuPackagingRecord): SkuPackagingEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    skuId: record.skuId,
    tierName: record.tierName,
    baseUomMultiplier: record.baseUomMultiplier,
    barcode: record.barcode,
    weightKg: parseNullableMetricNumber(record.weightKg),
    lengthCm: parseNullableMetricNumber(record.lengthCm),
    widthCm: parseNullableMetricNumber(record.widthCm),
    heightCm: parseNullableMetricNumber(record.heightCm),
    isActive: record.isActive,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class PackagingRepository {
  async listBySku(warehouseId: string, skuId: string): Promise<readonly SkuPackagingEntity[]> {
    const database = getDatabase();
    const rows = await database
      .select()
      .from(skuPackaging)
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.skuId, skuId)))
      .orderBy(
        asc(skuPackaging.baseUomMultiplier),
        asc(skuPackaging.tierName),
        asc(skuPackaging.id),
      );
    return rows.map(mapPackagingRecord);
  }

  async findByIdInTxForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    packagingId: string,
  ): Promise<SkuPackagingEntity | null> {
    const rows = await transaction
      .select()
      .from(skuPackaging)
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
      .for("update");
    return rows[0] ? mapPackagingRecord(rows[0]) : null;
  }

  async existsTierNameCaseInsensitiveInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
    tierName: string,
    excludePackagingId?: string,
  ): Promise<boolean> {
    const normalized = tierName.trim().toLowerCase();
    const rows = await transaction
      .select({ id: skuPackaging.id })
      .from(skuPackaging)
      .where(
        and(
          eq(skuPackaging.warehouseId, warehouseId),
          eq(skuPackaging.skuId, skuId),
          sql`lower(${skuPackaging.tierName}) = ${normalized}`,
          excludePackagingId ? sql`${skuPackaging.id} <> ${excludePackagingId}` : undefined,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async syncPackagingBarcodeInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    packagingId: string,
    normalizedBarcode: string | null,
  ): Promise<void> {
    await transaction
      .delete(catalogBarcodes)
      .where(
        and(
          eq(catalogBarcodes.warehouseId, warehouseId),
          eq(catalogBarcodes.skuPackagingId, packagingId),
        ),
      );

    if (normalizedBarcode) {
      await transaction.insert(catalogBarcodes).values({
        id: generateUuidV7(),
        warehouseId,
        normalizedBarcode,
        skuId: null,
        skuPackagingId: packagingId,
      });
    }
  }

  async insertPackaging(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly skuId: string;
      readonly tierName: string;
      readonly baseUomMultiplier: number;
      readonly barcode: string | null;
      readonly weightKg: string | null;
      readonly lengthCm: string | null;
      readonly widthCm: string | null;
      readonly heightCm: string | null;
    },
  ): Promise<SkuPackagingEntity> {
    const rows = await transaction
      .insert(skuPackaging)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        skuId: input.skuId,
        tierName: input.tierName,
        baseUomMultiplier: input.baseUomMultiplier,
        barcode: input.barcode,
        weightKg: input.weightKg,
        lengthCm: input.lengthCm,
        widthCm: input.widthCm,
        heightCm: input.heightCm,
        isActive: true,
      })
      .returning();

    const inserted = rows[0];
    if (!inserted) {
      throw new Error("Failed to insert SKU packaging tier.");
    }
    await this.syncPackagingBarcodeInTx(transaction, input.warehouseId, inserted.id, input.barcode);
    return mapPackagingRecord(inserted);
  }

  async updatePackaging(
    transaction: DatabaseTransaction,
    warehouseId: string,
    packagingId: string,
    input: {
      readonly tierName: string;
      readonly baseUomMultiplier: number;
      readonly barcode: string | null;
      readonly weightKg: string | null;
      readonly lengthCm: string | null;
      readonly widthCm: string | null;
      readonly heightCm: string | null;
    },
  ): Promise<SkuPackagingEntity | null> {
    const rows = await transaction
      .update(skuPackaging)
      .set({
        tierName: input.tierName,
        baseUomMultiplier: input.baseUomMultiplier,
        barcode: input.barcode,
        weightKg: input.weightKg,
        lengthCm: input.lengthCm,
        widthCm: input.widthCm,
        heightCm: input.heightCm,
        updatedAt: new Date(),
      })
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
      .returning();

    const updated = rows[0];
    if (!updated) {
      return null;
    }
    await this.syncPackagingBarcodeInTx(transaction, warehouseId, updated.id, input.barcode);
    return mapPackagingRecord(updated);
  }

  async updatePackagingActiveState(
    transaction: DatabaseTransaction,
    warehouseId: string,
    packagingId: string,
    isActive: boolean,
  ): Promise<SkuPackagingEntity | null> {
    const rows = await transaction
      .update(skuPackaging)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
      .returning();
    return rows[0] ? mapPackagingRecord(rows[0]) : null;
  }

  async deletePackaging(
    transaction: DatabaseTransaction,
    warehouseId: string,
    packagingId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .delete(skuPackaging)
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
      .returning({ id: skuPackaging.id });
    return rows.length > 0;
  }
}
