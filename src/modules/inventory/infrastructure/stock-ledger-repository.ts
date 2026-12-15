import { and, eq, or, sql } from "drizzle-orm";
import { stockLedgerEntries } from "@/shared/db/schema";
import type { LedgerLocationType, MovementKind, QualityStatus, ReasonCode } from "../domain";
import {
  type BoundaryTotalsSummary,
  type StockLedgerEntryEntity,
  toDrizzleTransaction,
} from "./types";

function mapStockLedgerRecord(
  record: typeof stockLedgerEntries.$inferSelect,
): StockLedgerEntryEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    skuId: record.skuId,
    batchId: record.batchId,
    qualityStatus: record.qualityStatus as QualityStatus,
    quantity: record.quantity,
    fromLocationType: record.fromLocationType as LedgerLocationType,
    fromLocationId: record.fromLocationId,
    toLocationType: record.toLocationType as LedgerLocationType,
    toLocationId: record.toLocationId,
    movementKind: record.movementKind as MovementKind,
    reasonCode: record.reasonCode as ReasonCode | null,
    reasonExplanation: record.reasonExplanation,
    putawayRuleId: record.putawayRuleId,
    operationReference: record.operationReference,
    actorUserId: record.actorUserId,
    createdAt: record.createdAt,
  };
}

export interface BoundaryAggregationRow {
  readonly fromLocationType: string;
  readonly toLocationType: string;
  readonly totalQuantity: number | string;
}

export function buildBoundaryTotalsFromRows(
  rows: readonly BoundaryAggregationRow[],
): BoundaryTotalsSummary {
  let externalSupplierNet = 0;
  let lostAndFoundNet = 0;
  let shippedNet = 0;

  for (const row of rows) {
    const quantity = Number(row.totalQuantity);
    if (row.fromLocationType === "external_supplier") {
      externalSupplierNet += quantity;
    }
    if (row.toLocationType === "external_supplier") {
      externalSupplierNet -= quantity;
    }
    if (row.fromLocationType === "lost_and_found") {
      lostAndFoundNet += quantity;
    }
    if (row.toLocationType === "lost_and_found") {
      lostAndFoundNet -= quantity;
    }
    if (row.fromLocationType === "shipped") {
      shippedNet += quantity;
    }
    if (row.toLocationType === "shipped") {
      shippedNet -= quantity;
    }
  }

  return {
    externalSupplierNet,
    lostAndFoundNet,
    shippedNet,
    netBoundaryOffset: externalSupplierNet + lostAndFoundNet + shippedNet,
  };
}

export class StockLedgerRepository {
  async insertEntryInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly qualityStatus: QualityStatus;
      readonly sourceQualityStatus?: QualityStatus | null;
      readonly quantity: number;
      readonly fromLocationType: LedgerLocationType;
      readonly fromLocationId: string | null;
      readonly toLocationType: LedgerLocationType;
      readonly toLocationId: string | null;
      readonly movementKind: MovementKind;
      readonly reasonCode: ReasonCode | null;
      readonly reasonExplanation: string | null;
      readonly putawayRuleId: string | null;
      readonly operationReference: string | null;
      readonly actorUserId: string;
    },
  ): Promise<StockLedgerEntryEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .insert(stockLedgerEntries)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        skuId: input.skuId,
        batchId: input.batchId,
        qualityStatus: input.qualityStatus,
        sourceQualityStatus: input.sourceQualityStatus ?? null,
        quantity: input.quantity,
        fromLocationType: input.fromLocationType,
        fromLocationId: input.fromLocationId,
        toLocationType: input.toLocationType,
        toLocationId: input.toLocationId,
        movementKind: input.movementKind,
        reasonCode: input.reasonCode,
        reasonExplanation: input.reasonExplanation,
        putawayRuleId: input.putawayRuleId,
        operationReference: input.operationReference,
        actorUserId: input.actorUserId,
      })
      .returning();
    const created = rows[0];
    if (!created) {
      throw new Error("StockLedgerEntry insert returned no row.");
    }
    return mapStockLedgerRecord(created);
  }

  async computeBoundaryTotalsInTx(
    transaction: unknown,
    warehouseId: string,
  ): Promise<BoundaryTotalsSummary> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({
        fromLocationType: stockLedgerEntries.fromLocationType,
        toLocationType: stockLedgerEntries.toLocationType,
        totalQuantity: sql<string>`COALESCE(SUM(${stockLedgerEntries.quantity}), 0)::bigint`,
      })
      .from(stockLedgerEntries)
      .where(
        and(
          eq(stockLedgerEntries.warehouseId, warehouseId),
          or(
            sql`${stockLedgerEntries.fromLocationType} IN ('external_supplier', 'shipped', 'lost_and_found')`,
            sql`${stockLedgerEntries.toLocationType} IN ('external_supplier', 'shipped', 'lost_and_found')`,
          ),
        ),
      )
      .groupBy(stockLedgerEntries.fromLocationType, stockLedgerEntries.toLocationType);

    return buildBoundaryTotalsFromRows(rows);
  }

  async hasEntriesForBinInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: stockLedgerEntries.id })
      .from(stockLedgerEntries)
      .where(
        and(
          eq(stockLedgerEntries.warehouseId, warehouseId),
          or(
            and(
              eq(stockLedgerEntries.fromLocationType, "bin"),
              eq(stockLedgerEntries.fromLocationId, binId),
            ),
            and(
              eq(stockLedgerEntries.toLocationType, "bin"),
              eq(stockLedgerEntries.toLocationId, binId),
            ),
          ),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async hasEntriesForSkuInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: stockLedgerEntries.id })
      .from(stockLedgerEntries)
      .where(
        and(eq(stockLedgerEntries.warehouseId, warehouseId), eq(stockLedgerEntries.skuId, skuId)),
      )
      .limit(1);
    return rows.length > 0;
  }

  async hasEntriesForBatchInTx(
    transaction: unknown,
    warehouseId: string,
    batchId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: stockLedgerEntries.id })
      .from(stockLedgerEntries)
      .where(
        and(
          eq(stockLedgerEntries.warehouseId, warehouseId),
          eq(stockLedgerEntries.batchId, batchId),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }
}
