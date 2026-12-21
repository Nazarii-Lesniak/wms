import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import {
  type BatchHoldEventRecord,
  type BatchRecord,
  batches,
  batchHoldEvents,
  users,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { BatchHoldReasonCode } from "../domain";
import type { BatchEntity, BatchHoldEventEntity } from "./types";

function mapBatchRecord(record: BatchRecord): BatchEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    skuId: record.skuId,
    batchNumber: record.batchNumber,
    manufacturedDate: record.manufacturedDate,
    expiryDate: record.expiryDate,
    isHeld: record.isHeld,
    currentHoldReasonCode: (record.currentHoldReasonCode as BatchHoldReasonCode | null) ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function mapHoldEventRecord(
  record: BatchHoldEventRecord,
  actorDisplayName: string | null,
): BatchHoldEventEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    batchId: record.batchId,
    actorUserId: record.actorUserId,
    actorDisplayName,
    action: record.action as "hold" | "release",
    reasonCode: record.reasonCode,
    note: record.note,
    createdAt: record.createdAt,
  };
}

export class BatchRepository {
  async listBySku(warehouseId: string, skuId: string): Promise<readonly BatchEntity[]> {
    const database = getDatabase();
    const rows = await database
      .select()
      .from(batches)
      .where(and(eq(batches.warehouseId, warehouseId), eq(batches.skuId, skuId)))
      .orderBy(
        sql`${batches.expiryDate} ASC NULLS LAST`,
        asc(batches.batchNumber),
        asc(batches.id),
      );
    return rows.map(mapBatchRecord);
  }

  async findByIdInTxForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    batchId: string,
  ): Promise<BatchEntity | null> {
    const rows = await transaction
      .select()
      .from(batches)
      .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, batchId)))
      .for("update");
    return rows[0] ? mapBatchRecord(rows[0]) : null;
  }

  async findByBatchNumberInTxForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
    batchNumber: string,
  ): Promise<BatchEntity | null> {
    const rows = await transaction
      .select()
      .from(batches)
      .where(
        and(
          eq(batches.warehouseId, warehouseId),
          eq(batches.skuId, skuId),
          eq(batches.batchNumber, batchNumber),
        ),
      )
      .for("update");
    return rows[0] ? mapBatchRecord(rows[0]) : null;
  }

  async existsByBatchNumberInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    skuId: string,
    batchNumber: string,
  ): Promise<boolean> {
    const rows = await transaction
      .select({ id: batches.id })
      .from(batches)
      .where(
        and(
          eq(batches.warehouseId, warehouseId),
          eq(batches.skuId, skuId),
          eq(batches.batchNumber, batchNumber),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async insertBatch(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly skuId: string;
      readonly batchNumber: string;
      readonly manufacturedDate: string | null;
      readonly expiryDate: string | null;
    },
  ): Promise<BatchEntity> {
    const rows = await transaction
      .insert(batches)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        skuId: input.skuId,
        batchNumber: input.batchNumber,
        manufacturedDate: input.manufacturedDate,
        expiryDate: input.expiryDate,
        isHeld: false,
        currentHoldReasonCode: null,
      })
      .returning();

    const inserted = rows[0];
    if (!inserted) {
      throw new Error("Failed to insert batch.");
    }
    return mapBatchRecord(inserted);
  }

  async updateBatchDates(
    transaction: DatabaseTransaction,
    warehouseId: string,
    batchId: string,
    input: {
      readonly manufacturedDate: string | null;
      readonly expiryDate: string | null;
    },
  ): Promise<BatchEntity | null> {
    const rows = await transaction
      .update(batches)
      .set({
        manufacturedDate: input.manufacturedDate,
        expiryDate: input.expiryDate,
        updatedAt: new Date(),
      })
      .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, batchId)))
      .returning();
    return rows[0] ? mapBatchRecord(rows[0]) : null;
  }

  async updateHoldState(
    transaction: DatabaseTransaction,
    warehouseId: string,
    batchId: string,
    input: {
      readonly isHeld: boolean;
      readonly currentHoldReasonCode: BatchHoldReasonCode | null;
    },
  ): Promise<BatchEntity | null> {
    const rows = await transaction
      .update(batches)
      .set({
        isHeld: input.isHeld,
        currentHoldReasonCode: input.currentHoldReasonCode,
        updatedAt: new Date(),
      })
      .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, batchId)))
      .returning();
    return rows[0] ? mapBatchRecord(rows[0]) : null;
  }

  async deleteBatch(
    transaction: DatabaseTransaction,
    warehouseId: string,
    batchId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .delete(batches)
      .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, batchId)))
      .returning({ id: batches.id });
    return rows.length > 0;
  }
}

/**
 * Append-only Batch Hold audit repository (`ADR-0006`): exposes zero update or delete methods.
 */
export class BatchHoldEventRepository {
  async listByBatch(
    warehouseId: string,
    batchId: string,
  ): Promise<readonly BatchHoldEventEntity[]> {
    const database = getDatabase();
    const rows = await database
      .select({
        event: batchHoldEvents,
        actorDisplayName: users.displayName,
      })
      .from(batchHoldEvents)
      .leftJoin(users, eq(users.id, batchHoldEvents.actorUserId))
      .where(
        and(eq(batchHoldEvents.warehouseId, warehouseId), eq(batchHoldEvents.batchId, batchId)),
      )
      .orderBy(desc(batchHoldEvents.createdAt), desc(batchHoldEvents.id));

    return rows.map((row) => mapHoldEventRecord(row.event, row.actorDisplayName ?? null));
  }

  async hasHoldHistory(
    transaction: DatabaseTransaction,
    warehouseId: string,
    batchId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .select({ total: count() })
      .from(batchHoldEvents)
      .where(
        and(eq(batchHoldEvents.warehouseId, warehouseId), eq(batchHoldEvents.batchId, batchId)),
      );
    return Number(rows[0]?.total ?? 0) > 0;
  }

  async insertEvent(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly batchId: string;
      readonly actorUserId: string;
      readonly action: "hold" | "release";
      readonly reasonCode: string;
      readonly note: string | null;
    },
  ): Promise<BatchHoldEventEntity> {
    const rows = await transaction
      .insert(batchHoldEvents)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        batchId: input.batchId,
        actorUserId: input.actorUserId,
        action: input.action,
        reasonCode: input.reasonCode,
        note: input.note,
      })
      .returning();

    const inserted = rows[0];
    if (!inserted) {
      throw new Error("Failed to append Batch Hold event.");
    }
    return mapHoldEventRecord(inserted, null);
  }
}
