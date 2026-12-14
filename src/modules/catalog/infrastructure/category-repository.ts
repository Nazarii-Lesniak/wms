import { and, asc, count, eq, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { type SkuCategoryRecord, skuCategories, skus } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { SkuCategoryEntity, SkuCategorySummaryEntity } from "./types";

function mapCategoryRecord(record: SkuCategoryRecord): SkuCategoryEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    name: record.name,
    isActive: record.isActive,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class CategoryRepository {
  async listByWarehouse(warehouseId: string): Promise<readonly SkuCategorySummaryEntity[]> {
    const database = getDatabase();
    const rows = await database
      .select({
        category: skuCategories,
        skuCount: sql<number>`COALESCE(COUNT(${skus.id})::int, 0)`,
      })
      .from(skuCategories)
      .leftJoin(
        skus,
        and(eq(skus.warehouseId, skuCategories.warehouseId), eq(skus.categoryId, skuCategories.id)),
      )
      .where(eq(skuCategories.warehouseId, warehouseId))
      .groupBy(skuCategories.id)
      .orderBy(asc(sql`lower(${skuCategories.name})`), asc(skuCategories.id));

    return rows.map((row) => ({
      ...mapCategoryRecord(row.category),
      skuCount: Number(row.skuCount ?? 0),
    }));
  }

  async findByIdInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    categoryId: string,
  ): Promise<SkuCategoryEntity | null> {
    const rows = await transaction
      .select()
      .from(skuCategories)
      .where(and(eq(skuCategories.warehouseId, warehouseId), eq(skuCategories.id, categoryId)))
      .limit(1);
    return rows[0] ? mapCategoryRecord(rows[0]) : null;
  }

  async findByIdInTxForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    categoryId: string,
  ): Promise<SkuCategoryEntity | null> {
    const rows = await transaction
      .select()
      .from(skuCategories)
      .where(and(eq(skuCategories.warehouseId, warehouseId), eq(skuCategories.id, categoryId)))
      .for("update");
    return rows[0] ? mapCategoryRecord(rows[0]) : null;
  }

  async existsByNameCaseInsensitiveInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    name: string,
    excludeCategoryId?: string,
  ): Promise<boolean> {
    const normalized = name.trim().toLowerCase();
    const rows = await transaction
      .select({ id: skuCategories.id })
      .from(skuCategories)
      .where(
        and(
          eq(skuCategories.warehouseId, warehouseId),
          sql`lower(${skuCategories.name}) = ${normalized}`,
          excludeCategoryId ? sql`${skuCategories.id} <> ${excludeCategoryId}` : undefined,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async countSkusInCategoryInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    categoryId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.categoryId, categoryId)));
    return Number(rows[0]?.total ?? 0);
  }

  async insertCategory(
    transaction: DatabaseTransaction,
    input: { readonly id: string; readonly warehouseId: string; readonly name: string },
  ): Promise<SkuCategoryEntity> {
    const rows = await transaction
      .insert(skuCategories)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        name: input.name,
        isActive: true,
      })
      .returning();
    const inserted = rows[0];
    if (!inserted) {
      throw new Error("Failed to insert SKU category.");
    }
    return mapCategoryRecord(inserted);
  }

  async updateCategoryName(
    transaction: DatabaseTransaction,
    warehouseId: string,
    categoryId: string,
    name: string,
  ): Promise<SkuCategoryEntity | null> {
    const rows = await transaction
      .update(skuCategories)
      .set({ name, updatedAt: new Date() })
      .where(and(eq(skuCategories.warehouseId, warehouseId), eq(skuCategories.id, categoryId)))
      .returning();
    return rows[0] ? mapCategoryRecord(rows[0]) : null;
  }

  async updateCategoryActiveState(
    transaction: DatabaseTransaction,
    warehouseId: string,
    categoryId: string,
    isActive: boolean,
  ): Promise<SkuCategoryEntity | null> {
    const rows = await transaction
      .update(skuCategories)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(skuCategories.warehouseId, warehouseId), eq(skuCategories.id, categoryId)))
      .returning();
    return rows[0] ? mapCategoryRecord(rows[0]) : null;
  }

  async deleteCategory(
    transaction: DatabaseTransaction,
    warehouseId: string,
    categoryId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .delete(skuCategories)
      .where(and(eq(skuCategories.warehouseId, warehouseId), eq(skuCategories.id, categoryId)))
      .returning({ id: skuCategories.id });
    return rows.length > 0;
  }
}
