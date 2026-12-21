import { and, eq, inArray, sql } from "drizzle-orm";
import { warehouseTasks } from "@/shared/db/schema";
import type {
  PutawayOverrideReasonCode,
  PutawayReclaimReasonCode,
  WarehouseTaskOrigin,
  WarehouseTaskStatus,
  WarehouseTaskType,
} from "../domain";
import { toDrizzleTransaction, type WarehouseTaskEntity } from "./types";

function mapTaskRecord(record: typeof warehouseTasks.$inferSelect): WarehouseTaskEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    taskType: record.taskType as WarehouseTaskType,
    status: record.status as WarehouseTaskStatus,
    needsTargetBin: record.needsTargetBin,
    sourceOrigin: record.sourceOrigin as WarehouseTaskOrigin,
    sourceReceiptBatchId: record.sourceReceiptBatchId,
    sourceDispositionId: record.sourceDispositionId,
    sourceBinId: record.sourceBinId ?? "",
    targetBinId: record.targetBinId,
    expectedCommitmentId: record.expectedCommitmentId,
    skuId: record.skuId ?? "",
    batchId: record.batchId,
    qualityStatus: record.qualityStatus as "good",
    quantity: record.quantity ?? 0,
    assignedToUserId: record.assignedToUserId,
    claimedAt: record.claimedAt,
    pickedUpAt: record.pickedUpAt,
    completedAt: record.completedAt,
    overrideReasonCode: (record.overrideReasonCode as PutawayOverrideReasonCode | null) ?? null,
    overrideReasonExplanation: record.overrideReasonExplanation,
    lastReclaimedByUserId: record.lastReclaimedByUserId,
    lastReclaimedAt: record.lastReclaimedAt,
    lastReclaimReasonCode:
      (record.lastReclaimReasonCode as PutawayReclaimReasonCode | null) ?? null,
    lastReclaimReasonExplanation: record.lastReclaimReasonExplanation,
    createdByUserId: record.createdByUserId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class WarehouseTaskRepository {
  async insertTaskInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly sourceOrigin: WarehouseTaskOrigin;
      readonly sourceReceiptBatchId: string | null;
      readonly sourceDispositionId: string | null;
      readonly sourceBinId: string;
      readonly targetBinId: string | null;
      readonly expectedCommitmentId: string | null;
      readonly needsTargetBin: boolean;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly quantity: number;
      readonly createdByUserId: string;
    },
  ): Promise<WarehouseTaskEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .insert(warehouseTasks)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        taskType: "putaway",
        status: "open",
        needsTargetBin: input.needsTargetBin,
        sourceOrigin: input.sourceOrigin,
        sourceReceiptBatchId: input.sourceReceiptBatchId,
        sourceDispositionId: input.sourceDispositionId,
        sourceBinId: input.sourceBinId,
        targetBinId: input.targetBinId,
        expectedCommitmentId: input.expectedCommitmentId,
        skuId: input.skuId,
        batchId: input.batchId,
        qualityStatus: "good",
        quantity: input.quantity,
        createdByUserId: input.createdByUserId,
      })
      .returning();
    const created = rows[0];
    if (!created) {
      throw new Error("WarehouseTask insert returned no row.");
    }
    return mapTaskRecord(created);
  }

  async findByIdInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    taskId: string,
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(warehouseTasks)
      .where(and(eq(warehouseTasks.warehouseId, warehouseId), eq(warehouseTasks.id, taskId)))
      .for("update");
    return rows[0] ? mapTaskRecord(rows[0]) : null;
  }

  async claimOpenTaskSkipLockedInTx(
    transaction: unknown,
    warehouseId: string,
    taskId: string,
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.id, taskId),
          eq(warehouseTasks.status, "open"),
        ),
      )
      .for("update", { skipLocked: true });
    return rows[0] ? mapTaskRecord(rows[0]) : null;
  }

  async findActiveTaskForWorkerInTx(
    transaction: unknown,
    warehouseId: string,
    workerUserId: string,
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.assignedToUserId, workerUserId),
          eq(warehouseTasks.status, "in_progress"),
        ),
      )
      .limit(1);
    return rows[0] ? mapTaskRecord(rows[0]) : null;
  }

  async findSpawnedTaskByReceiptBatchInTx(
    transaction: unknown,
    warehouseId: string,
    receiptBatchId: string,
  ): Promise<{ readonly taskId: string; readonly needsTargetBin: boolean } | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: warehouseTasks.id, needsTargetBin: warehouseTasks.needsTargetBin })
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.sourceReceiptBatchId, receiptBatchId),
        ),
      )
      .limit(1);
    const row = rows[0];
    return row ? { taskId: row.id, needsTargetBin: row.needsTargetBin } : null;
  }

  async hasOpenTasksForBinInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ id: warehouseTasks.id })
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          inArray(warehouseTasks.status, ["open", "in_progress"]),
          sql`(${warehouseTasks.sourceBinId} = ${binId} OR ${warehouseTasks.targetBinId} = ${binId})`,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async updateTaskInTx(
    transaction: unknown,
    warehouseId: string,
    taskId: string,
    patch: {
      readonly status?: WarehouseTaskStatus;
      readonly needsTargetBin?: boolean;
      readonly sourceBinId?: string;
      readonly targetBinId?: string | null;
      readonly expectedCommitmentId?: string | null;
      readonly assignedToUserId?: string | null;
      readonly claimedAt?: Date | null;
      readonly pickedUpAt?: Date | null;
      readonly completedAt?: Date | null;
      readonly overrideReasonCode?: PutawayOverrideReasonCode | null;
      readonly overrideReasonExplanation?: string | null;
      readonly lastReclaimedByUserId?: string | null;
      readonly lastReclaimedAt?: Date | null;
      readonly lastReclaimReasonCode?: PutawayReclaimReasonCode | null;
      readonly lastReclaimReasonExplanation?: string | null;
    },
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(warehouseTasks)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(and(eq(warehouseTasks.warehouseId, warehouseId), eq(warehouseTasks.id, taskId)))
      .returning();
    return rows[0] ? mapTaskRecord(rows[0]) : null;
  }

  async getStagedPutawayQuantityInTx(
    transaction: unknown,
    warehouseId: string,
    sourceBinId: string,
    skuId: string,
    batchId: string | null,
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const batchPredicate =
      batchId === null
        ? sql`${warehouseTasks.batchId} IS NULL`
        : eq(warehouseTasks.batchId, batchId);

    const rows = await tx
      .select({
        totalQuantity: sql<number>`COALESCE(SUM(${warehouseTasks.quantity}), 0)::int`,
      })
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.sourceBinId, sourceBinId),
          eq(warehouseTasks.skuId, skuId),
          batchPredicate,
          inArray(warehouseTasks.status, ["open", "in_progress"]),
          sql`${warehouseTasks.pickedUpAt} IS NULL`,
        ),
      );
    return rows[0]?.totalQuantity ?? 0;
  }

  async syncTasksAfterSoftFreezeInTx(
    transaction: unknown,
    warehouseId: string,
    frozenBinId: string,
    redirectedCommitments: readonly {
      readonly id: string;
      readonly binId: string;
      readonly isUnplaced: boolean;
    }[],
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    let updatedCount = 0;

    for (const commitment of redirectedCommitments) {
      const updated = await tx
        .update(warehouseTasks)
        .set({
          targetBinId: commitment.isUnplaced ? null : commitment.binId,
          needsTargetBin: commitment.isUnplaced,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(warehouseTasks.warehouseId, warehouseId),
            eq(warehouseTasks.expectedCommitmentId, commitment.id),
            inArray(warehouseTasks.status, ["open", "in_progress"]),
          ),
        )
        .returning({ id: warehouseTasks.id });
      updatedCount += updated.length;
    }

    const fallback = await tx
      .update(warehouseTasks)
      .set({
        targetBinId: null,
        needsTargetBin: true,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.targetBinId, frozenBinId),
          inArray(warehouseTasks.status, ["open", "in_progress"]),
        ),
      )
      .returning({ id: warehouseTasks.id });
    updatedCount += fallback.length;

    return updatedCount;
  }
}
