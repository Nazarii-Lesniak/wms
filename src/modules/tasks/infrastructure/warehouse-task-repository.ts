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
    outboundOrderId: record.outboundOrderId,
    isVip: record.isVip,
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
    claimToken: record.claimToken,
    attemptNumber: record.attemptNumber,
    priorAuditorUserId: record.priorAuditorUserId,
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
          inArray(warehouseTasks.status, ["in_progress", "bound_pending"]),
        ),
      )
      .orderBy(sql`CASE WHEN ${warehouseTasks.status} = 'in_progress' THEN 0 ELSE 1 END`)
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
          inArray(warehouseTasks.status, ["open", "in_progress", "bound_pending"]),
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
            inArray(warehouseTasks.status, ["open", "in_progress", "bound_pending"]),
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
          inArray(warehouseTasks.status, ["open", "in_progress", "bound_pending"]),
        ),
      )
      .returning({ id: warehouseTasks.id });
    updatedCount += fallback.length;

    return updatedCount;
  }

  async insertOutboundTaskInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly taskType: "pick" | "putback";
      readonly status: "open" | "in_progress" | "bound_pending";
      readonly sourceOrigin: WarehouseTaskOrigin;
      readonly outboundOrderId: string;
      readonly isVip: boolean;
      readonly sourceBinId: string | null;
      readonly targetBinId: string | null;
      readonly expectedCommitmentId: string | null;
      readonly needsTargetBin: boolean;
      readonly skuId: string | null;
      readonly batchId: string | null;
      readonly quantity: number | null;
      readonly assignedToUserId: string | null;
      readonly claimedAt: Date | null;
      readonly pickedUpAt: Date | null;
      readonly createdByUserId: string;
    },
  ): Promise<WarehouseTaskEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .insert(warehouseTasks)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        taskType: input.taskType,
        status: input.status,
        needsTargetBin: input.needsTargetBin,
        sourceOrigin: input.sourceOrigin,
        sourceReceiptBatchId: null,
        sourceDispositionId: null,
        outboundOrderId: input.outboundOrderId,
        isVip: input.isVip,
        sourceBinId: input.sourceBinId,
        targetBinId: input.targetBinId,
        expectedCommitmentId: input.expectedCommitmentId,
        skuId: input.skuId,
        batchId: input.batchId,
        qualityStatus: "good",
        quantity: input.quantity,
        assignedToUserId: input.assignedToUserId,
        claimedAt: input.claimedAt,
        pickedUpAt: input.pickedUpAt,
        createdByUserId: input.createdByUserId,
      })
      .returning();
    const created = rows[0];
    if (!created) {
      throw new Error("Outbound WarehouseTask insert returned no row.");
    }
    return mapTaskRecord(created);
  }

  async upsertBlindRecountTaskInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly sourceBinId: string;
      readonly outboundOrderId: string | null;
      readonly createdByUserId: string;
    },
  ): Promise<string> {
    const tx = toDrizzleTransaction(transaction);
    const inserted = await tx
      .insert(warehouseTasks)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        taskType: "blind_recount",
        status: "open",
        needsTargetBin: false,
        sourceOrigin: "short_pick_freeze",
        outboundOrderId: input.outboundOrderId,
        isVip: false,
        sourceBinId: input.sourceBinId,
        qualityStatus: "good",
        createdByUserId: input.createdByUserId,
      })
      .onConflictDoNothing()
      .returning({ id: warehouseTasks.id });

    if (inserted[0]) {
      return inserted[0].id;
    }

    const existing = await tx
      .select({ id: warehouseTasks.id })
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, input.warehouseId),
          eq(warehouseTasks.sourceBinId, input.sourceBinId),
          eq(warehouseTasks.taskType, "blind_recount"),
          inArray(warehouseTasks.status, ["open", "in_progress"]),
        ),
      )
      .limit(1);

    return existing[0]?.id ?? input.id;
  }

  async findByOutboundOrderIdInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
    taskTypes?: readonly WarehouseTaskType[],
  ): Promise<readonly WarehouseTaskEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const conditions = [
      eq(warehouseTasks.warehouseId, warehouseId),
      eq(warehouseTasks.outboundOrderId, outboundOrderId),
    ];
    if (taskTypes && taskTypes.length > 0) {
      conditions.push(inArray(warehouseTasks.taskType, [...taskTypes]));
    }
    const rows = await tx
      .select()
      .from(warehouseTasks)
      .where(and(...conditions))
      .for("update");
    return rows.map(mapTaskRecord);
  }

  async updateVipByOutboundOrderInTx(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
    isVip: boolean,
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(warehouseTasks)
      .set({ isVip, updatedAt: new Date() })
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.outboundOrderId, outboundOrderId),
          inArray(warehouseTasks.status, ["open", "in_progress", "bound_pending"]),
        ),
      )
      .returning({ id: warehouseTasks.id });
    return rows.length;
  }

  async cancelOpenPickTasksByOutboundOrderInTx(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(warehouseTasks)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.outboundOrderId, outboundOrderId),
          eq(warehouseTasks.taskType, "pick"),
          inArray(warehouseTasks.status, ["open", "in_progress"]),
        ),
      )
      .returning({ id: warehouseTasks.id });
    return rows.length;
  }

  async completePickTasksByOutboundOrderInTx(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
    completedAt: Date,
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(warehouseTasks)
      .set({
        status: "completed",
        completedAt,
        updatedAt: completedAt,
      })
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.outboundOrderId, outboundOrderId),
          eq(warehouseTasks.taskType, "pick"),
          eq(warehouseTasks.status, "in_progress"),
        ),
      )
      .returning({ id: warehouseTasks.id });
    return rows.length;
  }

  async promoteNextBoundPendingPutbackInTx(
    transaction: unknown,
    warehouseId: string,
    workerUserId: string,
    now: Date,
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const pendingRows = await tx
      .select()
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.assignedToUserId, workerUserId),
          eq(warehouseTasks.status, "bound_pending"),
        ),
      )
      .orderBy(sql`${warehouseTasks.createdAt} ASC`, sql`${warehouseTasks.id} ASC`)
      .limit(1)
      .for("update");

    const nextTask = pendingRows[0];
    if (!nextTask) {
      return null;
    }

    const updated = await tx
      .update(warehouseTasks)
      .set({
        status: "in_progress",
        claimedAt: nextTask.claimedAt ?? now,
        pickedUpAt: nextTask.pickedUpAt ?? now,
        updatedAt: now,
      })
      .where(and(eq(warehouseTasks.warehouseId, warehouseId), eq(warehouseTasks.id, nextTask.id)))
      .returning();

    return updated[0] ? mapTaskRecord(updated[0]) : null;
  }

  async createBlindRecountTaskInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly sourceOrigin: "cycle_count_campaign" | "recount_rejection";
      readonly sourceBinId: string;
      readonly attemptNumber: number;
      readonly priorAuditorUserId?: string | null;
      readonly createdByUserId: string;
    },
  ): Promise<WarehouseTaskEntity> {
    const tx = toDrizzleTransaction(transaction);
    const [inserted] = await tx
      .insert(warehouseTasks)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        taskType: "blind_recount",
        status: "open",
        needsTargetBin: false,
        sourceOrigin: input.sourceOrigin,
        sourceBinId: input.sourceBinId,
        qualityStatus: "good",
        attemptNumber: input.attemptNumber,
        priorAuditorUserId: input.priorAuditorUserId ?? null,
        createdByUserId: input.createdByUserId,
      })
      .returning();
    if (!inserted) {
      throw new Error("Failed to insert blind_recount task");
    }
    return mapTaskRecord(inserted);
  }

  async findActiveBlindRecountForBinInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.sourceBinId, binId),
          eq(warehouseTasks.taskType, "blind_recount"),
          inArray(warehouseTasks.status, ["open", "in_progress"]),
        ),
      )
      .limit(1)
      .for("update");
    return rows[0] ? mapTaskRecord(rows[0]) : null;
  }

  async lockBlindRecountTaskInTx(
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
          eq(warehouseTasks.taskType, "blind_recount"),
        ),
      )
      .limit(1)
      .for("update");
    return rows[0] ? mapTaskRecord(rows[0]) : null;
  }

  async claimBlindRecountTaskInTx(
    transaction: unknown,
    input: {
      readonly warehouseId: string;
      readonly taskId: string;
      readonly actorUserId: string;
      readonly claimToken: string;
    },
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const locked = await tx
      .select()
      .from(warehouseTasks)
      .where(
        and(
          eq(warehouseTasks.warehouseId, input.warehouseId),
          eq(warehouseTasks.id, input.taskId),
          eq(warehouseTasks.taskType, "blind_recount"),
          eq(warehouseTasks.status, "open"),
        ),
      )
      .limit(1)
      .for("update", { skipLocked: true });

    if (!locked[0]) {
      return null;
    }

    const now = new Date();
    const [updated] = await tx
      .update(warehouseTasks)
      .set({
        status: "in_progress",
        assignedToUserId: input.actorUserId,
        claimedAt: now,
        claimToken: input.claimToken,
        updatedAt: now,
      })
      .where(
        and(
          eq(warehouseTasks.warehouseId, input.warehouseId),
          eq(warehouseTasks.id, input.taskId),
          eq(warehouseTasks.status, "open"),
        ),
      )
      .returning();

    return updated ? mapTaskRecord(updated) : null;
  }

  async completeBlindRecountTaskInTx(
    transaction: unknown,
    warehouseId: string,
    taskId: string,
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const now = new Date();
    const [updated] = await tx
      .update(warehouseTasks)
      .set({
        status: "completed",
        completedAt: now,
        claimToken: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.id, taskId),
          eq(warehouseTasks.taskType, "blind_recount"),
          eq(warehouseTasks.status, "in_progress"),
        ),
      )
      .returning();
    return updated ? mapTaskRecord(updated) : null;
  }

  async cancelOpenCampaignBlindRecountTaskInTx(
    transaction: unknown,
    warehouseId: string,
    taskId: string,
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const now = new Date();
    const [updated] = await tx
      .update(warehouseTasks)
      .set({
        status: "cancelled",
        claimToken: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.id, taskId),
          eq(warehouseTasks.taskType, "blind_recount"),
          eq(warehouseTasks.status, "open"),
          eq(warehouseTasks.sourceOrigin, "cycle_count_campaign"),
        ),
      )
      .returning();
    return updated ? mapTaskRecord(updated) : null;
  }

  async reclaimBlindRecountTaskInTx(
    transaction: unknown,
    input: {
      readonly warehouseId: string;
      readonly taskId: string;
      readonly supervisorUserId: string;
      readonly reasonCode: string;
      readonly reasonExplanation: string | null;
    },
  ): Promise<WarehouseTaskEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const now = new Date();
    const [updated] = await tx
      .update(warehouseTasks)
      .set({
        status: "open",
        assignedToUserId: null,
        claimedAt: null,
        pickedUpAt: null,
        claimToken: null,
        lastReclaimedByUserId: input.supervisorUserId,
        lastReclaimedAt: now,
        lastReclaimReasonCode: input.reasonCode,
        lastReclaimReasonExplanation: input.reasonExplanation,
        updatedAt: now,
      })
      .where(
        and(
          eq(warehouseTasks.warehouseId, input.warehouseId),
          eq(warehouseTasks.id, input.taskId),
          eq(warehouseTasks.taskType, "blind_recount"),
          eq(warehouseTasks.status, "in_progress"),
        ),
      )
      .returning();
    return updated ? mapTaskRecord(updated) : null;
  }
}
