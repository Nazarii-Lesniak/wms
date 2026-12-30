import { consumeRateLimit } from "@/modules/auth";
import {
  createExpectedCommitmentForBinInTx,
  hasNonEmptyVirtualCartInTx,
  postVirtualLocationTransferInTx,
  releaseExpectedCommitmentInTx,
  suggestAndCommitPutawayInTx,
  transferAllocatedToCartInTx,
  transferBetweenVirtualCartsInTx,
  transferCartToStagingBinInTx,
} from "@/modules/inventory";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProvider,
  isStrictRuntimeProviderMode,
  setCrossModuleProvider,
} from "@/shared/runtime";
import {
  abortPutawayTaskUseCase,
  abortPutbackTaskUseCase,
  claimOutboundTaskUseCase,
  claimPutawayTaskUseCase,
  completePutawayTaskUseCase,
  completePutbackTaskUseCase,
  createPutawayTaskInTxUseCase,
  type OutboundTaskLifecyclePort,
  overridePutawayTargetUseCase,
  pickupPutawayTaskUseCase,
  pickupPutbackTaskUseCase,
  reassignCartPutbackTaskUseCase,
  reclaimOutboundTaskUseCase,
  reclaimPutawayTaskUseCase,
  type TasksAppPorts,
} from "./application";
import type { WarehouseTaskOrigin, WarehouseTaskStatus, WarehouseTaskType } from "./domain";
import {
  TaskQueryRepository,
  TasksLookupRepository,
  WarehouseTaskRepository,
} from "./infrastructure";

export function setOutboundTaskLifecycleProvider(provider: OutboundTaskLifecyclePort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.TASKS_OUTBOUND_LIFECYCLE, provider);
}

function resolveOutboundTaskLifecycleProvider(): OutboundTaskLifecyclePort | undefined {
  const registered = getCrossModuleProvider<OutboundTaskLifecyclePort>(
    CROSS_MODULE_PROVIDER_KEYS.TASKS_OUTBOUND_LIFECYCLE,
  );
  if (registered) {
    return registered;
  }
  if (isStrictRuntimeProviderMode()) {
    const missingProviderError = () =>
      Promise.resolve(
        err(
          createAppError(
            "INTERNAL_ERROR",
            "Cross-module provider 'tasks:outboundTaskLifecycleProvider' is not registered. Ensure src/instrumentation.ts register() has executed.",
          ),
        ),
      );
    return {
      onPickTaskClaimedInTx: missingProviderError,
      onPickTaskReclaimedEmptyInTx: missingProviderError,
      onPickTaskReclaimedWithCartInTx: missingProviderError,
      onPutbackCompletedInTx: missingProviderError,
      onCartPutbackReassignedInTx: missingProviderError,
    };
  }
  return undefined;
}

export function buildDefaultTasksPorts(): TasksAppPorts {
  const taskRepo = new WarehouseTaskRepository();
  const lookupRepo = new TasksLookupRepository();

  return {
    generateId: () => generateUuidV7(),
    now: () => new Date(),
    runInTransaction: (work) => withResultTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const warehouseContext = await requireWarehouseContext(userId, warehouseId);
      if (!warehouseContext.ok) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      return ok({
        warehouseId: warehouseContext.value.warehouse.id,
        activeRole: warehouseContext.value.activeRole,
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) =>
      lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId),
    consumeWriteRateLimit: async (warehouseId, userId, scope = "inbound_tasks_write") => {
      const rateResult = await consumeRateLimit({
        scope,
        rawKey: `${warehouseId}:${userId}`,
      });
      return { allowed: rateResult.allowed, retryAfterSeconds: rateResult.retryAfterSeconds };
    },
    inventory: {
      suggestAndCommitPutawayInTx: (transaction, input) =>
        suggestAndCommitPutawayInTx(transaction as DatabaseTransaction, input),
      releaseExpectedCommitmentInTx: (transaction, input) =>
        releaseExpectedCommitmentInTx(transaction as DatabaseTransaction, input),
      postVirtualLocationTransferInTx: (transaction, input) =>
        postVirtualLocationTransferInTx(transaction as DatabaseTransaction, input),
      createExpectedCommitmentForBinInTx: async (transaction, input) => {
        const created = await createExpectedCommitmentForBinInTx(
          transaction as DatabaseTransaction,
          {
            warehouseId: input.warehouseId,
            actorUserId: input.actorUserId,
            binId: input.binId,
            skuId: input.skuId,
            batchId: input.batchId,
            qualityStatus: "good",
            quantity: input.quantity,
            putawayRuleId: null,
            sourceReference: input.sourceReference,
          },
        );
        if (!created.ok) {
          return created;
        }
        return ok({ commitmentId: created.value.id });
      },
      hasNonEmptyVirtualCartInTx: (transaction, warehouseId, userId) =>
        hasNonEmptyVirtualCartInTx(transaction as DatabaseTransaction, warehouseId, userId),
      transferBetweenVirtualCartsInTx: (transaction, input) =>
        transferBetweenVirtualCartsInTx(transaction as DatabaseTransaction, input),
      transferAllocatedToCartInTx: (transaction, input) =>
        transferAllocatedToCartInTx(transaction as DatabaseTransaction, input),
      transferCartToStagingBinInTx: (transaction, input) =>
        transferCartToStagingBinInTx(transaction as DatabaseTransaction, {
          ...input,
          cartUserId: input.actorUserId,
        }),
    },
    topology: {
      findBinByIdInTx: (transaction, warehouseId, binId) =>
        lookupRepo.findBinByIdInTx(transaction, warehouseId, binId),
      findFallbackSourceZoneBinInTx: (transaction, warehouseId, preferredBinId) =>
        lookupRepo.findFallbackSourceZoneBinInTx(transaction, warehouseId, preferredBinId),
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
      promoteNextBoundPendingPutbackInTx: (tx, warehouseId, workerUserId, now) =>
        taskRepo.promoteNextBoundPendingPutbackInTx(tx, warehouseId, workerUserId, now),
    },
    outboundLifecycle: resolveOutboundTaskLifecycleProvider(),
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

async function withTasksAuditLog<TData>(
  operation: string,
  warehouseId: string,
  actorUserId: string,
  work: () => Promise<Result<TData, AppError>>,
): Promise<Result<TData, AppError>> {
  const startedAt = Date.now();
  try {
    const result = await work();
    console.info(
      JSON.stringify({
        module: "tasks",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: result.ok ? "OK" : result.error.code,
      }),
    );
    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        module: "tasks",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: "ERROR",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    throw error;
  }
}

export async function claimPutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return withTasksAuditLog("claimPutawayTask", input.warehouseId, input.actorUserId, () =>
    claimPutawayTaskUseCase(buildDefaultTasksPorts(), input),
  );
}

export async function pickupPutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
  readonly scannedSourceBinId?: string | null;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return withTasksAuditLog("pickupPutawayTask", input.warehouseId, input.actorUserId, () =>
    pickupPutawayTaskUseCase(buildDefaultTasksPorts(), input),
  );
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
  return withTasksAuditLog("overridePutawayTarget", input.warehouseId, input.actorUserId, () =>
    overridePutawayTargetUseCase(buildDefaultTasksPorts(), input),
  );
}

export async function completePutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
  readonly scannedTargetBinId?: string | null;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return withTasksAuditLog("completePutawayTask", input.warehouseId, input.actorUserId, () =>
    completePutawayTaskUseCase(buildDefaultTasksPorts(), input),
  );
}

export async function abortPutawayTask(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly taskId: string;
}) {
  if (!isValidUuid(input.taskId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  return withTasksAuditLog("abortPutawayTask", input.warehouseId, input.actorUserId, () =>
    abortPutawayTaskUseCase(buildDefaultTasksPorts(), input),
  );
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
  return withTasksAuditLog("reclaimPutawayTask", input.warehouseId, input.actorUserId, () =>
    reclaimPutawayTaskUseCase(buildDefaultTasksPorts(), input),
  );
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

export async function findSpawnedTaskByReceiptBatchInTx(
  transaction: unknown,
  warehouseId: string,
  receiptBatchId: string,
) {
  return new WarehouseTaskRepository().findSpawnedTaskByReceiptBatchInTx(
    transaction,
    warehouseId,
    receiptBatchId,
  );
}

export async function hasOpenTasksForBinInTx(
  transaction: unknown,
  warehouseId: string,
  binId: string,
) {
  return new WarehouseTaskRepository().hasOpenTasksForBinInTx(transaction, warehouseId, binId);
}

export async function listWarehouseTasks(
  userId: string,
  warehouseId: string,
  filters: {
    readonly status?: WarehouseTaskStatus;
    readonly taskType?: WarehouseTaskType;
    readonly skuId?: string;
    readonly assignedToUserId?: string;
    readonly needsTargetBin?: boolean;
    readonly isVip?: boolean;
    readonly outboundOrderId?: string;
    readonly search?: string;
    readonly cursor?: string;
    readonly before?: string;
    readonly limit?: number;
  },
) {
  const warehouseContext = await requireWarehouseContext(userId, warehouseId);
  if (!warehouseContext.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return withTasksAuditLog("listWarehouseTasks", warehouseId, userId, async () => {
    const page = await new TaskQueryRepository().listTasks(warehouseId, filters);
    return ok(page);
  });
}

export async function getWarehouseTaskDetail(userId: string, warehouseId: string, taskId: string) {
  if (!isValidUuid(taskId)) {
    return err(createAppError("NOT_FOUND", "Putaway task not found."));
  }
  const warehouseContext = await requireWarehouseContext(userId, warehouseId);
  if (!warehouseContext.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return withTasksAuditLog("getWarehouseTaskDetail", warehouseId, userId, async () => {
    const detail = await new TaskQueryRepository().getTaskDetail(warehouseId, taskId);
    if (!detail) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    return ok(detail);
  });
}

export async function claimOutboundTask(userId: string, warehouseId: string, taskId: string) {
  if (!isValidUuid(taskId)) {
    return err(createAppError("NOT_FOUND", "Task not found."));
  }
  return claimOutboundTaskUseCase(buildDefaultTasksPorts(), userId, warehouseId, taskId);
}

export async function reclaimOutboundTask(
  userId: string,
  warehouseId: string,
  taskId: string,
  input: {
    readonly mode: "release_open" | "cart_recovery" | "post_pick_cancel";
    readonly reasonCode: string;
    readonly reasonExplanation?: string | null;
  },
) {
  if (!isValidUuid(taskId)) {
    return err(createAppError("NOT_FOUND", "Task not found."));
  }
  return reclaimOutboundTaskUseCase(buildDefaultTasksPorts(), userId, warehouseId, taskId, input);
}

export async function pickupPutbackTask(
  userId: string,
  warehouseId: string,
  taskId: string,
  input?: { readonly scannedSourceBinId?: string },
) {
  if (!isValidUuid(taskId)) {
    return err(createAppError("NOT_FOUND", "Putback task not found."));
  }
  return pickupPutbackTaskUseCase(buildDefaultTasksPorts(), userId, warehouseId, taskId, input);
}

export async function completePutbackTask(userId: string, warehouseId: string, taskId: string) {
  if (!isValidUuid(taskId)) {
    return err(createAppError("NOT_FOUND", "Putback task not found."));
  }
  return completePutbackTaskUseCase(buildDefaultTasksPorts(), userId, warehouseId, taskId);
}

export async function abortPutbackTask(userId: string, warehouseId: string, taskId: string) {
  if (!isValidUuid(taskId)) {
    return err(createAppError("NOT_FOUND", "Putback task not found."));
  }
  return abortPutbackTaskUseCase(buildDefaultTasksPorts(), userId, warehouseId, taskId);
}

export async function reassignCartPutbackTask(
  userId: string,
  warehouseId: string,
  taskId: string,
  input: { readonly targetWorkerUserId: string; readonly physicalHandoffConfirmed?: boolean },
) {
  if (!isValidUuid(taskId) || !isValidUuid(input.targetWorkerUserId)) {
    return err(
      createAppError("VALIDATION_ERROR", "Valid taskId and targetWorkerUserId are required."),
    );
  }
  return reassignCartPutbackTaskUseCase(
    buildDefaultTasksPorts(),
    userId,
    warehouseId,
    taskId,
    input,
  );
}

export async function insertOutboundTaskInTx(
  transaction: unknown,
  input: Parameters<WarehouseTaskRepository["insertOutboundTaskInTx"]>[1],
) {
  const repository = new WarehouseTaskRepository();
  return repository.insertOutboundTaskInTx(transaction, input);
}

export async function upsertBlindRecountTaskInTx(
  transaction: unknown,
  input: Parameters<WarehouseTaskRepository["upsertBlindRecountTaskInTx"]>[1],
) {
  const repository = new WarehouseTaskRepository();
  return repository.upsertBlindRecountTaskInTx(transaction, input);
}

export async function updateVipByOutboundOrderInTx(
  transaction: unknown,
  warehouseId: string,
  outboundOrderId: string,
  isVip: boolean,
) {
  const repository = new WarehouseTaskRepository();
  return repository.updateVipByOutboundOrderInTx(transaction, warehouseId, outboundOrderId, isVip);
}

export async function cancelOpenPickTasksByOutboundOrderInTx(
  transaction: unknown,
  warehouseId: string,
  outboundOrderId: string,
) {
  const repository = new WarehouseTaskRepository();
  return repository.cancelOpenPickTasksByOutboundOrderInTx(
    transaction,
    warehouseId,
    outboundOrderId,
  );
}

export async function completePickTasksByOutboundOrderInTx(
  transaction: unknown,
  warehouseId: string,
  outboundOrderId: string,
  completedAt: Date,
) {
  const repository = new WarehouseTaskRepository();
  return repository.completePickTasksByOutboundOrderInTx(
    transaction,
    warehouseId,
    outboundOrderId,
    completedAt,
  );
}

export async function findTasksByOutboundOrderInTxForUpdate(
  transaction: unknown,
  warehouseId: string,
  outboundOrderId: string,
  taskTypes?: readonly WarehouseTaskType[],
) {
  const repository = new WarehouseTaskRepository();
  return repository.findByOutboundOrderIdInTxForUpdate(
    transaction,
    warehouseId,
    outboundOrderId,
    taskTypes,
  );
}

export async function createBlindRecountTaskInTx(
  transaction: unknown,
  input: Parameters<WarehouseTaskRepository["createBlindRecountTaskInTx"]>[1],
) {
  return new WarehouseTaskRepository().createBlindRecountTaskInTx(transaction, input);
}

export async function findActiveBlindRecountForBinInTx(
  transaction: unknown,
  warehouseId: string,
  binId: string,
) {
  return new WarehouseTaskRepository().findActiveBlindRecountForBinInTx(
    transaction,
    warehouseId,
    binId,
  );
}

export async function lockBlindRecountTaskInTx(
  transaction: unknown,
  warehouseId: string,
  taskId: string,
) {
  return new WarehouseTaskRepository().lockBlindRecountTaskInTx(transaction, warehouseId, taskId);
}

export async function claimBlindRecountTaskInTx(
  transaction: unknown,
  input: Parameters<WarehouseTaskRepository["claimBlindRecountTaskInTx"]>[1],
) {
  return new WarehouseTaskRepository().claimBlindRecountTaskInTx(transaction, input);
}

export async function completeBlindRecountTaskInTx(
  transaction: unknown,
  warehouseId: string,
  taskId: string,
) {
  return new WarehouseTaskRepository().completeBlindRecountTaskInTx(
    transaction,
    warehouseId,
    taskId,
  );
}

export async function cancelOpenCampaignBlindRecountTaskInTx(
  transaction: unknown,
  warehouseId: string,
  taskId: string,
) {
  return new WarehouseTaskRepository().cancelOpenCampaignBlindRecountTaskInTx(
    transaction,
    warehouseId,
    taskId,
  );
}

export async function reclaimBlindRecountTaskInTx(
  transaction: unknown,
  input: Parameters<WarehouseTaskRepository["reclaimBlindRecountTaskInTx"]>[1],
) {
  return new WarehouseTaskRepository().reclaimBlindRecountTaskInTx(transaction, input);
}
