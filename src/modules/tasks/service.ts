import { and, eq } from "drizzle-orm";
import { consumeRateLimit } from "@/modules/auth";
import {
  postVirtualLocationTransferInTx,
  releaseExpectedCommitmentInTx,
  suggestAndCommitPutawayInTx,
} from "@/modules/inventory";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { bins, expectedCommitments, zones } from "@/shared/db/schema";
import { type DatabaseTransaction, withTransaction } from "@/shared/db/transaction";
import { createAppError, err, ok } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  abortPutawayTaskUseCase,
  claimPutawayTaskUseCase,
  completePutawayTaskUseCase,
  createPutawayTaskInTxUseCase,
  overridePutawayTargetUseCase,
  pickupPutawayTaskUseCase,
  reclaimPutawayTaskUseCase,
  type TasksAppPorts,
} from "./application";
import type { WarehouseTaskOrigin, WarehouseTaskStatus } from "./domain";
import { TaskQueryRepository, WarehouseTaskRepository } from "./infrastructure";

export function buildDefaultTasksPorts(): TasksAppPorts {
  const taskRepo = new WarehouseTaskRepository();

  return {
    generateId: () => generateUuidV7(),
    now: () => new Date(),
    runInTransaction: (work) => withTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const ctx = await requireWarehouseContext(userId, warehouseId);
      if (!ctx.ok) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      return ok({
        warehouseId: ctx.value.warehouse.id,
        activeRole: ctx.value.activeRole,
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) =>
      lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId),
    consumeWriteRateLimit: async (warehouseId, userId) => {
      const res = await consumeRateLimit({
        scope: "inbound_tasks_write",
        rawKey: `${warehouseId}:${userId}`,
      });
      return { allowed: res.allowed, retryAfterSeconds: res.retryAfterSeconds };
    },
    inventory: {
      suggestAndCommitPutawayInTx: (transaction, input) =>
        suggestAndCommitPutawayInTx(transaction as DatabaseTransaction, input),
      releaseExpectedCommitmentInTx: (transaction, input) =>
        releaseExpectedCommitmentInTx(transaction as DatabaseTransaction, input),
      postVirtualLocationTransferInTx: (transaction, input) =>
        postVirtualLocationTransferInTx(transaction as DatabaseTransaction, input),
      createExpectedCommitmentForBinInTx: async (transaction, input) => {
        const tx = transaction as DatabaseTransaction;
        const id = generateUuidV7();
        await tx.insert(expectedCommitments).values({
          id,
          warehouseId: input.warehouseId,
          binId: input.binId,
          skuId: input.skuId,
          batchId: input.batchId,
          qualityStatus: "good",
          quantity: input.quantity,
          putawayRuleId: null,
          sourceReference: input.sourceReference,
          status: "active",
          isUnplaced: false,
          createdByUserId: input.actorUserId,
        });
        return ok({ commitmentId: id });
      },
    },
    topology: {
      findBinByIdInTx: async (transaction, warehouseId, binId) => {
        const tx = transaction as DatabaseTransaction;
        const rows = await tx
          .select({
            id: bins.id,
            canonicalAddress: bins.canonicalAddress,
            zoneType: zones.zoneType,
            isActive: bins.isActive,
            isFrozen: bins.isFrozen,
          })
          .from(bins)
          .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
          .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
          .limit(1);
        return rows[0] ?? null;
      },
      findFallbackSourceZoneBinInTx: async (transaction, warehouseId, preferredBinId) => {
        const tx = transaction as DatabaseTransaction;
        const preferredRows = await tx
          .select({
            id: bins.id,
            canonicalAddress: bins.canonicalAddress,
            zoneId: bins.zoneId,
            isActive: bins.isActive,
            isFrozen: bins.isFrozen,
          })
          .from(bins)
          .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, preferredBinId)))
          .limit(1);
        const preferred = preferredRows[0];
        if (!preferred) {
          return null;
        }
        if (preferred.isActive && !preferred.isFrozen) {
          return { id: preferred.id, canonicalAddress: preferred.canonicalAddress };
        }
        const fallbackRows = await tx
          .select({ id: bins.id, canonicalAddress: bins.canonicalAddress })
          .from(bins)
          .where(
            and(
              eq(bins.warehouseId, warehouseId),
              eq(bins.zoneId, preferred.zoneId),
              eq(bins.isActive, true),
              eq(bins.isFrozen, false),
            ),
          )
          .limit(1);
        return fallbackRows[0] ?? null;
      },
    },
    tasks: {
      insertTaskInTx: (tx, input) => taskRepo.insertTaskInTx(tx, input),
      findByIdInTxForUpdate: (tx, warehouseId, taskId) =>
        taskRepo.findByIdInTxForUpdate(tx, warehouseId, taskId),
      claimOpenTaskSkipLockedInTx: (tx, warehouseId, taskId) =>
        taskRepo.claimOpenTaskSkipLockedInTx(tx, warehouseId, taskId),
      findActiveTaskForWorkerInTx: (tx, warehouseId, workerUserId) =>
        taskRepo.findActiveTaskForWorkerInTx(tx, warehouseId, workerUserId),
      updateTaskInTx: (tx, warehouseId, taskId, patch) =>
        taskRepo.updateTaskInTx(tx, warehouseId, taskId, patch),
    },
  };
}

export async function createPutawayTaskInTx(
  transaction: unknown,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly sourceOrigin: WarehouseTaskOrigin;
    readonly sourceReceiptBatchId: string | null;
    readonly sourceDispositionId: string | null;
    readonly sourceBinId: string;
    readonly skuId: string;
    readonly batchId: string | null;
    readonly quantity: number;
  },
) {
  return createPutawayTaskInTxUseCase(buildDefaultTasksPorts(), transaction, input);
}

export async function claimPutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return claimPutawayTaskUseCase(buildDefaultTasksPorts(), input);
}

export async function pickupPutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return pickupPutawayTaskUseCase(buildDefaultTasksPorts(), input);
}

export async function overridePutawayTarget(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
  readonly targetBinId: string;
  readonly reasonCode: string;
  readonly reasonExplanation?: string | null;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return overridePutawayTargetUseCase(buildDefaultTasksPorts(), input);
}

export async function completePutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return completePutawayTaskUseCase(buildDefaultTasksPorts(), input);
}

export async function abortPutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return abortPutawayTaskUseCase(buildDefaultTasksPorts(), input);
}

export async function reclaimPutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
  readonly reasonCode: string;
  readonly reasonExplanation?: string | null;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return reclaimPutawayTaskUseCase(buildDefaultTasksPorts(), input);
}

export async function getStagedPutawayQuantityInTx(
  transaction: unknown,
  warehouseId: string,
  sourceBinId: string,
  skuId: string,
  batchId: string | null,
): Promise<number> {
  return new WarehouseTaskRepository().getStagedPutawayQuantityInTx(
    transaction,
    warehouseId,
    sourceBinId,
    skuId,
    batchId,
  );
}

export async function syncTasksAfterSoftFreezeInTx(
  transaction: unknown,
  warehouseId: string,
  frozenBinId: string,
  redirectedCommitments: readonly {
    readonly id: string;
    readonly binId: string;
    readonly isUnplaced: boolean;
  }[],
): Promise<number> {
  return new WarehouseTaskRepository().syncTasksAfterSoftFreezeInTx(
    transaction,
    warehouseId,
    frozenBinId,
    redirectedCommitments,
  );
}

export async function findActiveTaskForWorkerInTx(
  transaction: unknown,
  warehouseId: string,
  workerUserId: string,
) {
  return new WarehouseTaskRepository().findActiveTaskForWorkerInTx(
    transaction,
    warehouseId,
    workerUserId,
  );
}

export async function listWarehouseTasks(
  userId: string,
  warehouseId: string,
  filters: {
    readonly status?: WarehouseTaskStatus;
    readonly cursor?: string;
    readonly limit?: number;
  },
) {
  const ctx = await requireWarehouseContext(userId, warehouseId);
  if (!ctx.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const page = await new TaskQueryRepository().listTasks(warehouseId, filters);
  return ok(page);
}

export async function getWarehouseTaskDetail(userId: string, warehouseId: string, taskId: string) {
  if (!isValidUuid(taskId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  const ctx = await requireWarehouseContext(userId, warehouseId);
  if (!ctx.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const detail = await new TaskQueryRepository().getTaskDetail(warehouseId, taskId);
  if (!detail) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return ok(detail);
}
