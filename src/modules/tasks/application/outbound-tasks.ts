import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  assertTaskCanClaim,
  assertTaskCanReclaim,
  isSingleActiveTaskViolation,
  validateTaskReasonCode,
} from "../domain";
import type { TasksAppPorts, WarehouseTaskSnapshot } from "./ports";

export async function claimOutboundTaskUseCase(
  ports: TasksAppPorts,
  actorUserId: string,
  warehouseId: string,
  taskId: string,
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "picker") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Picker / Storekeeper is required to claim floor tasks.",
      ),
    );
  }

  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId, "outbound_write");
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many task write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }

  try {
    return await ports.runInTransaction(async (transaction) => {
      const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
      if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

      const activeTask = await ports.tasks.findActiveTaskForWorkerInTx(
        transaction,
        warehouseId,
        actorUserId,
      );
      const lockedTask = await ports.tasks.claimOpenTaskSkipLockedInTx(
        transaction,
        warehouseId,
        taskId,
      );
      if (!lockedTask) {
        return err(
          createAppError(
            "TASK_ALREADY_CLAIMED",
            "Task not found or already claimed by another worker.",
          ),
        );
      }

      if (lockedTask.taskType !== "pick" && lockedTask.taskType !== "putback") {
        return err(
          createAppError(
            "CONFLICT",
            `Task type '${lockedTask.taskType}' cannot be claimed through the outbound floor claim endpoint.`,
          ),
        );
      }

      const claimCheck = assertTaskCanClaim({
        taskStatus: lockedTask.status,
        assignedToUserId: lockedTask.assignedToUserId,
        actorAlreadyHasActiveTask: Boolean(activeTask),
      });
      if (!claimCheck.ok) return claimCheck;

      const now = ports.now();
      let targetBinId = lockedTask.targetBinId;
      let expectedCommitmentId = lockedTask.expectedCommitmentId;
      let needsTargetBin = lockedTask.needsTargetBin;

      if (lockedTask.taskType === "putback" && lockedTask.needsTargetBin) {
        const suggestion = await ports.inventory.suggestAndCommitPutawayInTx(transaction, {
          warehouseId,
          actorUserId,
          skuId: lockedTask.skuId,
          batchId: lockedTask.batchId,
          qualityStatus: "good",
          quantity: lockedTask.quantity,
          commitExpected: true,
          sourceReference: `putback_claim:${lockedTask.id}`,
        });
        if (suggestion.ok) {
          targetBinId = suggestion.value.targetBinId;
          expectedCommitmentId = suggestion.value.expectedCommitmentId;
          needsTargetBin = false;
        }
      }

      const updated = await ports.tasks.updateTaskInTx(transaction, warehouseId, lockedTask.id, {
        status: "in_progress",
        assignedToUserId: actorUserId,
        claimedAt: now,
        targetBinId,
        expectedCommitmentId,
        needsTargetBin,
      });
      if (!updated) return err(createAppError("NOT_FOUND", "Task not found."));

      if (lockedTask.taskType === "pick" && lockedTask.outboundOrderId && ports.outboundLifecycle) {
        const lifecycleResult = await ports.outboundLifecycle.onPickTaskClaimedInTx(
          transaction,
          warehouseId,
          lockedTask.outboundOrderId,
          actorUserId,
        );
        if (!lifecycleResult.ok) return lifecycleResult;
      }

      return ok(updated);
    });
  } catch (error) {
    if (isSingleActiveTaskViolation(error)) {
      return err(
        createAppError(
          "CONFLICT",
          "You already have an active in-progress floor task in this warehouse.",
        ),
      );
    }
    throw error;
  }
}

export interface OutboundReclaimResult {
  readonly order: unknown | null;
  readonly reclaimedTask: WarehouseTaskSnapshot;
  readonly spawnedPutbackTasks: readonly WarehouseTaskSnapshot[];
}

export async function reclaimOutboundTaskUseCase(
  ports: TasksAppPorts,
  actorUserId: string,
  warehouseId: string,
  taskId: string,
  input: {
    readonly mode?: "release_open" | "cart_recovery" | "post_pick_cancel" | null;
    readonly reasonCode: string;
    readonly reasonExplanation?: string | null;
  },
): Promise<Result<OutboundReclaimResult, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "warehouse_manager") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Warehouse Manager / Supervisor is required to reclaim stalled tasks.",
      ),
    );
  }

  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId, "outbound_write");
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many task write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }

  const reasonCheck = validateTaskReasonCode({
    kind: "reclaim",
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation ?? null,
  });
  if (!reasonCheck.ok) return reasonCheck;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Task not found."));

    const reclaimCheck = assertTaskCanReclaim({ taskStatus: task.status });
    if (!reclaimCheck.ok) return reclaimCheck;
    if (task.taskType !== "pick" || !task.outboundOrderId || !task.assignedToUserId) {
      return err(createAppError("CONFLICT", "Task is not an active picking task."));
    }

    const previousAssignee = task.assignedToUserId;
    const hasCartStock =
      (await ports.inventory.hasNonEmptyVirtualCartInTx?.(
        transaction,
        warehouseId,
        previousAssignee,
      )) ?? false;

    const effectiveMode = input.mode ?? "release_open";
    const now = ports.now();
    if (hasCartStock && effectiveMode === "release_open") {
      return err(
        createAppError(
          "CONFLICT",
          "Cannot release_open a picking task with units already in the picker's virtual cart; choose cart_recovery or post_pick_cancel.",
        ),
      );
    }

    if (!hasCartStock) {
      const updated = await ports.tasks.updateTaskInTx(transaction, warehouseId, task.id, {
        status: "open",
        assignedToUserId: null,
        claimedAt: null,
        pickedUpAt: null,
        lastReclaimedByUserId: actorUserId,
        lastReclaimedAt: now,
        lastReclaimReasonCode: reasonCheck.value
          .reasonCode as WarehouseTaskSnapshot["lastReclaimReasonCode"],
        lastReclaimReasonExplanation: reasonCheck.value.reasonExplanation,
      });
      if (!updated) return err(createAppError("NOT_FOUND", "Task not found."));

      let lifecycleOrder: unknown | null = null;
      let spawnedPutbackTasks: readonly WarehouseTaskSnapshot[] = [];
      if (ports.outboundLifecycle) {
        const res = await ports.outboundLifecycle.onPickTaskReclaimedEmptyInTx(
          transaction,
          warehouseId,
          task.outboundOrderId,
        );
        if (!res.ok) return res;
        if (res.value) {
          lifecycleOrder = res.value.order ?? null;
          spawnedPutbackTasks = (res.value.spawnedPutbackTasks ??
            []) as readonly WarehouseTaskSnapshot[];
        }
      }
      return ok({
        order: lifecycleOrder,
        reclaimedTask: updated,
        spawnedPutbackTasks,
      });
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, warehouseId, task.id, {
      status: "cancelled",
      lastReclaimedByUserId: actorUserId,
      lastReclaimedAt: now,
      lastReclaimReasonCode: reasonCheck.value
        .reasonCode as WarehouseTaskSnapshot["lastReclaimReasonCode"],
      lastReclaimReasonExplanation: reasonCheck.value.reasonExplanation,
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Task not found."));

    let lifecycleOrder: unknown | null = null;
    let spawnedPutbackTasks: readonly WarehouseTaskSnapshot[] = [];
    if (ports.outboundLifecycle) {
      const res = await ports.outboundLifecycle.onPickTaskReclaimedWithCartInTx(
        transaction,
        warehouseId,
        task.outboundOrderId,
        {
          mode: effectiveMode === "post_pick_cancel" ? "post_pick_cancel" : "cart_recovery",
          actorUserId,
          previousPickerUserId: previousAssignee,
          reasonCode: reasonCheck.value.reasonCode,
          reasonExplanation: reasonCheck.value.reasonExplanation,
        },
      );
      if (!res.ok) return res;
      if (res.value) {
        lifecycleOrder = res.value.order ?? null;
        spawnedPutbackTasks = (res.value.spawnedPutbackTasks ??
          []) as readonly WarehouseTaskSnapshot[];
      }
    }

    return ok({
      order: lifecycleOrder,
      reclaimedTask: updated,
      spawnedPutbackTasks,
    });
  });
}
