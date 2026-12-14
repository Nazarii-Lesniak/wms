import { and, asc, eq, ne, sql } from "drizzle-orm";
import { expectedCommitments, putawayRules, stockLedgerEntries } from "@/shared/db/schema";
import type { PutawayRuleKind } from "../domain";
import { type PutawayRuleEntity, toDrizzleTransaction } from "./types";

function mapPutawayRuleRecord(record: typeof putawayRules.$inferSelect): PutawayRuleEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    ruleKind: record.ruleKind as PutawayRuleKind,
    staticBinId: record.staticBinId,
    skuId: record.skuId,
    skuCategoryId: record.skuCategoryId,
    targetZoneId: record.targetZoneId,
    minTierLevel: record.minTierLevel,
    maxTierLevel: record.maxTierLevel,
    allowMixedSku: record.allowMixedSku,
    allowMixedBatch: record.allowMixedBatch,
    priorityRank: record.priorityRank,
    isActive: record.isActive,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class PutawayRuleRepository {
  async findByIdInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    ruleId: string,
  ): Promise<PutawayRuleEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(putawayRules)
      .where(and(eq(putawayRules.warehouseId, warehouseId), eq(putawayRules.id, ruleId)))
      .for("update");
    const row = rows[0];
    return row ? mapPutawayRuleRecord(row) : null;
  }

  async findActiveStaticRuleForBinInTx(
    transaction: unknown,
    warehouseId: string,
    staticBinId: string,
    excludeRuleId?: string,
  ): Promise<PutawayRuleEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const conditions = [
      eq(putawayRules.warehouseId, warehouseId),
      eq(putawayRules.ruleKind, "static_bin"),
      eq(putawayRules.staticBinId, staticBinId),
      eq(putawayRules.isActive, true),
    ];
    if (excludeRuleId) {
      conditions.push(ne(putawayRules.id, excludeRuleId));
    }
    const rows = await tx
      .select()
      .from(putawayRules)
      .where(and(...conditions))
      .limit(1);
    const row = rows[0];
    return row ? mapPutawayRuleRecord(row) : null;
  }

  async hasActiveStaticRuleForBinAndSkuInTx(
    transaction: unknown,
    warehouseId: string,
    staticBinId: string,
    skuId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: putawayRules.id })
      .from(putawayRules)
      .where(
        and(
          eq(putawayRules.warehouseId, warehouseId),
          eq(putawayRules.ruleKind, "static_bin"),
          eq(putawayRules.staticBinId, staticBinId),
          eq(putawayRules.skuId, skuId),
          eq(putawayRules.isActive, true),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async listActiveForCascadeInTx(
    transaction: unknown,
    warehouseId: string,
  ): Promise<readonly PutawayRuleEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(putawayRules)
      .where(and(eq(putawayRules.warehouseId, warehouseId), eq(putawayRules.isActive, true)))
      .orderBy(asc(putawayRules.priorityRank), asc(putawayRules.createdAt), asc(putawayRules.id));
    return rows.map(mapPutawayRuleRecord);
  }

  async hasLedgerOrExpectedReferencesInTx(
    transaction: unknown,
    warehouseId: string,
    ruleId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const expectedRows = await tx
      .select({ id: expectedCommitments.id })
      .from(expectedCommitments)
      .where(
        and(
          eq(expectedCommitments.warehouseId, warehouseId),
          eq(expectedCommitments.putawayRuleId, ruleId),
        ),
      )
      .limit(1);
    if (expectedRows.length > 0) {
      return true;
    }

    const ledgerRows = await tx
      .select({ id: stockLedgerEntries.id })
      .from(stockLedgerEntries)
      .where(
        and(
          eq(stockLedgerEntries.warehouseId, warehouseId),
          eq(stockLedgerEntries.putawayRuleId, ruleId),
        ),
      )
      .limit(1);
    return ledgerRows.length > 0;
  }

  async hasAnyRuleForBinInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: putawayRules.id })
      .from(putawayRules)
      .where(and(eq(putawayRules.warehouseId, warehouseId), eq(putawayRules.staticBinId, binId)))
      .limit(1);
    return rows.length > 0;
  }

  async hasAnyRuleForSkuInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: putawayRules.id })
      .from(putawayRules)
      .where(and(eq(putawayRules.warehouseId, warehouseId), eq(putawayRules.skuId, skuId)))
      .limit(1);
    return rows.length > 0;
  }

  async hasAnyRuleForCategoryInTx(
    transaction: unknown,
    warehouseId: string,
    categoryId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: putawayRules.id })
      .from(putawayRules)
      .where(
        and(eq(putawayRules.warehouseId, warehouseId), eq(putawayRules.skuCategoryId, categoryId)),
      )
      .limit(1);
    return rows.length > 0;
  }

  async insertRule(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly ruleKind: PutawayRuleKind;
      readonly staticBinId: string | null;
      readonly skuId: string | null;
      readonly skuCategoryId: string | null;
      readonly targetZoneId: string | null;
      readonly minTierLevel: number | null;
      readonly maxTierLevel: number | null;
      readonly allowMixedSku: boolean;
      readonly allowMixedBatch: boolean;
      readonly priorityRank: number;
    },
  ): Promise<PutawayRuleEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .insert(putawayRules)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        ruleKind: input.ruleKind,
        staticBinId: input.staticBinId,
        skuId: input.skuId,
        skuCategoryId: input.skuCategoryId,
        targetZoneId: input.targetZoneId,
        minTierLevel: input.minTierLevel,
        maxTierLevel: input.maxTierLevel,
        allowMixedSku: input.allowMixedSku,
        allowMixedBatch: input.allowMixedBatch,
        priorityRank: input.priorityRank,
        isActive: true,
      })
      .returning();
    const created = rows[0];
    if (!created) {
      throw new Error("PutawayRule insert returned no row.");
    }
    return mapPutawayRuleRecord(created);
  }

  async updateRule(
    transaction: unknown,
    warehouseId: string,
    ruleId: string,
    patch: {
      readonly targetZoneId?: string | null;
      readonly minTierLevel?: number | null;
      readonly maxTierLevel?: number | null;
      readonly allowMixedSku?: boolean;
      readonly allowMixedBatch?: boolean;
      readonly priorityRank?: number;
      readonly isActive?: boolean;
    },
  ): Promise<PutawayRuleEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(putawayRules)
      .set({
        ...patch,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(putawayRules.warehouseId, warehouseId), eq(putawayRules.id, ruleId)))
      .returning();
    const updated = rows[0];
    return updated ? mapPutawayRuleRecord(updated) : null;
  }

  async deleteRule(transaction: unknown, warehouseId: string, ruleId: string): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const deleted = await tx
      .delete(putawayRules)
      .where(and(eq(putawayRules.warehouseId, warehouseId), eq(putawayRules.id, ruleId)))
      .returning({ id: putawayRules.id });
    return deleted.length > 0;
  }
}
