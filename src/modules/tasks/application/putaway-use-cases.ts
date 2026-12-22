import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  assertTaskCanAbort,
  assertTaskCanClaim,
  assertTaskCanComplete,
  assertTaskCanOverrideTarget,
  assertTaskCanPickup,
  assertTaskCanReclaim,
  isSingleActiveTaskViolation,
  type PutawayOverrideReasonCode,
  type PutawayReclaimReasonCode,
  validateTaskReasonCode,
  type WarehouseTaskOrigin,
} from "../domain";
import type { TasksAppPorts, WarehouseTaskSnapshot } from "./ports";

const PICKER_ROLES = new Set(["picker"]);
const SUPERVISOR_ROLES = new Set(["warehouse_manager"]);

async function requireTaskRoleInTx(
  ports: TasksAppPorts,
  warehouseId: string,
  actorUserId: string,
  allowedRoles: ReadonlySet<string>,
  roleError: string,
): Promise<Result<void, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return member;
  }
  if (!allowedRoles.has(member.value.activeRole)) {
    return err(createAppError("FORBIDDEN", roleError));
  }
  return ok(undefined);
}

async function requireTaskRoleAndRateLimit(
  ports: TasksAppPorts,
  warehouseId: string,
  actorUserId: string,
  allowedRoles: ReadonlySet<string>,
  roleError: string,
): Promise<Result<void, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return member;
  }
  if (!allowedRoles.has(member.value.activeRole)) {
    return err(createAppError("FORBIDDEN", roleError));
  }
  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many task requests. Please retry shortly.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }
  return ok(undefined);
}

export async function createPutawayTaskInTxUseCase(
  ports: TasksAppPorts,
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
): Promise<{
  readonly taskId: string;
  readonly targetBinId: string | null;
  readonly needsTargetBin: boolean;
}> {
  const taskId = ports.generateId();
  const suggestion = await ports.inventory.suggestAndCommitPutawayInTx(transaction, {
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    quantity: input.quantity,
    commitExpected: true,
    sourceReference: `putaway-task:${taskId}`,
  });

  const targetBinId = suggestion.ok ? suggestion.value.targetBinId : null;
  const expectedCommitmentId = suggestion.ok ? suggestion.value.expectedCommitmentId : null;
  const needsTargetBin = !suggestion.ok;

  const created = await ports.tasks.insertTaskInTx(transaction, {
    id: taskId,
    warehouseId: input.warehouseId,
    sourceOrigin: input.sourceOrigin,
    sourceReceiptBatchId: input.sourceReceiptBatchId,
    sourceDispositionId: input.sourceDispositionId,
    sourceBinId: input.sourceBinId,
    targetBinId,
    expectedCommitmentId,
    needsTargetBin,
    skuId: input.skuId,
    batchId: input.batchId,
    quantity: input.quantity,
    createdByUserId: input.actorUserId,
  });

  return {
    taskId: created.id,
    targetBinId: created.targetBinId,
    needsTargetBin: created.needsTargetBin,
  };
}

export async function claimPutawayTaskUseCase(
  ports: TasksAppPorts,
  input: { readonly warehouseId: string; readonly actorUserId: string; readonly taskId: string },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const guard = await requireTaskRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    PICKER_ROLES,
    "Only Picker / Storekeeper can claim putaway tasks.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireTaskRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      PICKER_ROLES,
      "Only Picker / Storekeeper can claim putaway tasks.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const activeForWorker = await ports.tasks.findActiveTaskForWorkerInTx(
      transaction,
      input.warehouseId,
      input.actorUserId,
    );

    const claimedRow = await ports.tasks.claimOpenTaskSkipLockedInTx(
      transaction,
      input.warehouseId,
      input.taskId,
    );
    if (!claimedRow) {
      const existing = await ports.tasks.findByIdInTxForUpdate(
        transaction,
        input.warehouseId,
        input.taskId,
      );
      if (!existing) {
        return err(createAppError("NOT_FOUND", "Putaway task not found."));
      }
      return err(
        createAppError("TASK_ALREADY_CLAIMED", "Putaway task is not open or already claimed."),
      );
    }

    if (claimedRow.taskType !== "putaway") {
      return err(
        createAppError(
          "CONFLICT",
          `Task type '${claimedRow.taskType}' cannot be claimed via the putaway endpoint.`,
        ),
      );
    }

    const canClaim = assertTaskCanClaim({
      taskStatus: claimedRow.status,
      assignedToUserId: claimedRow.assignedToUserId,
      actorAlreadyHasActiveTask: activeForWorker !== null,
    });
    if (!canClaim.ok) {
      return canClaim;
    }

    let nextTargetBinId = claimedRow.targetBinId;
    let nextCommitmentId = claimedRow.expectedCommitmentId;
    let nextNeedsTargetBin = claimedRow.needsTargetBin;

    if (claimedRow.needsTargetBin) {
      const suggestion = await ports.inventory.suggestAndCommitPutawayInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        skuId: claimedRow.skuId,
        batchId: claimedRow.batchId,
        qualityStatus: "good",
        quantity: claimedRow.quantity,
        commitExpected: true,
        sourceReference: `putaway-task:${claimedRow.id}`,
      });
      if (suggestion.ok) {
        if (claimedRow.expectedCommitmentId) {
          const released = await ports.inventory.releaseExpectedCommitmentInTx(transaction, {
            warehouseId: input.warehouseId,
            commitmentId: claimedRow.expectedCommitmentId,
          });
          if (!released.ok) {
            return released;
          }
        }
        nextTargetBinId = suggestion.value.targetBinId;
        nextCommitmentId = suggestion.value.expectedCommitmentId;
        nextNeedsTargetBin = false;
      }
    }

    try {
      const updated = await ports.tasks.updateTaskInTx(
        transaction,
        input.warehouseId,
        claimedRow.id,
        {
          status: "in_progress",
          assignedToUserId: input.actorUserId,
          claimedAt: ports.now(),
          targetBinId: nextTargetBinId,
          expectedCommitmentId: nextCommitmentId,
          needsTargetBin: nextNeedsTargetBin,
        },
      );
      if (!updated) {
        return err(createAppError("NOT_FOUND", "Putaway task not found."));
      }
      return ok(updated);
    } catch (error) {
      if (isSingleActiveTaskViolation(error)) {
        return err(
          createAppError("CONFLICT", "Worker already has an active in-progress putaway task."),
        );
      }
      throw error;
    }
  });
}

export async function pickupPutawayTaskUseCase(
  ports: TasksAppPorts,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly taskId: string;
    readonly scannedSourceBinId?: string | null;
  },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const guard = await requireTaskRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    PICKER_ROLES,
    "Only Picker / Storekeeper can pick up putaway stock.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireTaskRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      PICKER_ROLES,
      "Only Picker / Storekeeper can pick up putaway stock.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const task = await ports.tasks.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.taskId,
    );
    if (!task) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    if (task.taskType !== "putaway") {
      return err(
        createAppError("CONFLICT", "Only Putaway tasks can be picked up via the putaway workflow."),
      );
    }

    if (input.scannedSourceBinId !== undefined && input.scannedSourceBinId !== task.sourceBinId) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Scanned source bin does not match the task source bin.",
          {
            field: "scannedSourceBinId",
          },
        ),
      );
    }

    const check = assertTaskCanPickup({
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId: input.actorUserId,
      pickedUpAt: task.pickedUpAt,
    });
    if (!check.ok) {
      return check;
    }

    const transfer = await ports.inventory.postVirtualLocationTransferInTx(transaction, {
      warehouseId: input.warehouseId,
      actorUserId: input.actorUserId,
      movementKind: "pick",
      skuId: task.skuId,
      batchId: task.batchId,
      qualityStatus: "good",
      quantity: task.quantity,
      fromLocationType: "bin",
      fromLocationId: task.sourceBinId,
      toLocationType: "cart_user",
      toLocationId: input.actorUserId,
      operationReference: `putaway-task:${task.id}:pickup`,
    });
    if (!transfer.ok) {
      return transfer;
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, input.warehouseId, task.id, {
      pickedUpAt: ports.now(),
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    return ok(updated);
  });
}

export async function overridePutawayTargetUseCase(
  ports: TasksAppPorts,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly taskId: string;
    readonly targetBinId: string;
    readonly reasonCode: string;
    readonly reasonExplanation?: string | null;
  },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const guard = await requireTaskRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    PICKER_ROLES,
    "Only Picker / Storekeeper can override putaway target bins.",
  );
  if (!guard.ok) {
    return guard;
  }

  const reason = validateTaskReasonCode({
    kind: "override",
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation,
  });
  if (!reason.ok) {
    return reason;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireTaskRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      PICKER_ROLES,
      "Only Picker / Storekeeper can override putaway target bins.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const task = await ports.tasks.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.taskId,
    );
    if (!task) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    if (task.taskType !== "putaway" && task.taskType !== "putback") {
      return err(
        createAppError(
          "CONFLICT",
          "Target bin override is only allowed for Putaway and Putback tasks.",
        ),
      );
    }

    const check = assertTaskCanOverrideTarget({
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId: input.actorUserId,
    });
    if (!check.ok) {
      return check;
    }

    const newTargetBin = await ports.topology.findBinByIdInTx(
      transaction,
      input.warehouseId,
      input.targetBinId,
    );
    if (!newTargetBin) {
      return err(createAppError("NOT_FOUND", "Target storage bin not found."));
    }
    if (!newTargetBin.isActive) {
      return err(
        createAppError("CONFLICT", `Target bin '${newTargetBin.canonicalAddress}' is inactive.`),
      );
    }
    if (newTargetBin.isFrozen) {
      return err(
        createAppError(
          "LOCATION_FROZEN",
          `Target bin '${newTargetBin.canonicalAddress}' is under Soft Freeze.`,
        ),
      );
    }
    if (newTargetBin.zoneType !== "storage") {
      return err(
        createAppError(
          "CONFLICT",
          `Putaway target must be a 'storage' zone bin (got '${newTargetBin.zoneType}').`,
        ),
      );
    }

    // Create and validate new commitment (bin lock, static rule, capacity) BEFORE releasing old commitment.
    const newCommitment = await ports.inventory.createExpectedCommitmentForBinInTx(transaction, {
      warehouseId: input.warehouseId,
      actorUserId: input.actorUserId,
      binId: newTargetBin.id,
      skuId: task.skuId,
      batchId: task.batchId,
      quantity: task.quantity,
      sourceReference: `putaway-task:${task.id}:override`,
    });
    if (!newCommitment.ok) {
      return newCommitment;
    }

    if (task.expectedCommitmentId) {
      const released = await ports.inventory.releaseExpectedCommitmentInTx(transaction, {
        warehouseId: input.warehouseId,
        commitmentId: task.expectedCommitmentId,
      });
      if (!released.ok) {
        return released;
      }
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, input.warehouseId, task.id, {
      targetBinId: newTargetBin.id,
      expectedCommitmentId: newCommitment.value.commitmentId,
      needsTargetBin: false,
      overrideReasonCode: reason.value.reasonCode as PutawayOverrideReasonCode,
      overrideReasonExplanation: reason.value.reasonExplanation,
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    return ok(updated);
  });
}

export async function completePutawayTaskUseCase(
  ports: TasksAppPorts,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly taskId: string;
    readonly scannedTargetBinId?: string | null;
  },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const guard = await requireTaskRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    PICKER_ROLES,
    "Only Picker / Storekeeper can complete putaway tasks.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireTaskRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      PICKER_ROLES,
      "Only Picker / Storekeeper can complete putaway tasks.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const task = await ports.tasks.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.taskId,
    );
    if (!task) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    if (task.taskType !== "putaway") {
      return err(
        createAppError("CONFLICT", "Only Putaway tasks can be completed via the putaway workflow."),
      );
    }

    const check = assertTaskCanComplete({
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId: input.actorUserId,
      pickedUpAt: task.pickedUpAt,
      needsTargetBin: task.needsTargetBin,
      targetBinId: task.targetBinId,
    });
    if (!check.ok || !task.targetBinId) {
      return check.ok ? err(createAppError("CONFLICT", "Target bin is missing.")) : check;
    }

    if (input.scannedTargetBinId !== undefined && input.scannedTargetBinId !== task.targetBinId) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Scanned target bin does not match the task target bin.",
          {
            field: "scannedTargetBinId",
          },
        ),
      );
    }

    const transfer = await ports.inventory.postVirtualLocationTransferInTx(transaction, {
      warehouseId: input.warehouseId,
      actorUserId: input.actorUserId,
      movementKind: "putback",
      skuId: task.skuId,
      batchId: task.batchId,
      qualityStatus: "good",
      quantity: task.quantity,
      fromLocationType: "cart_user",
      fromLocationId: input.actorUserId,
      toLocationType: "bin",
      toLocationId: task.targetBinId,
      expectedCommitmentId: task.expectedCommitmentId,
      enforceStorageZone: true,
      operationReference: `putaway-task:${task.id}:complete`,
    });
    if (!transfer.ok) {
      return transfer;
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, input.warehouseId, task.id, {
      status: "completed",
      completedAt: ports.now(),
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    return ok(updated);
  });
}

export async function abortPutawayTaskUseCase(
  ports: TasksAppPorts,
  input: { readonly warehouseId: string; readonly actorUserId: string; readonly taskId: string },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const guard = await requireTaskRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    PICKER_ROLES,
    "Only Picker / Storekeeper can abort putaway tasks.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireTaskRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      PICKER_ROLES,
      "Only Picker / Storekeeper can abort putaway tasks.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const task = await ports.tasks.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.taskId,
    );
    if (!task) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    if (task.taskType !== "putaway") {
      return err(
        createAppError("CONFLICT", "Only Putaway tasks can be aborted via the putaway workflow."),
      );
    }

    const check = assertTaskCanAbort({
      taskType: task.taskType,
      sourceOrigin: task.sourceOrigin,
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId: input.actorUserId,
    });
    if (!check.ok) {
      return check;
    }

    let nextSourceBinId = task.sourceBinId;
    let nextTargetBinId = task.targetBinId;
    let nextCommitmentId = task.expectedCommitmentId;
    let nextNeedsTargetBin = task.needsTargetBin;

    if (task.pickedUpAt !== null) {
      const returnBin = await ports.topology.findFallbackSourceZoneBinInTx(
        transaction,
        input.warehouseId,
        task.sourceBinId,
      );
      if (!returnBin) {
        return err(
          createAppError(
            "LOCATION_FROZEN",
            "No active unfrozen bin exists in the source zone. Unfreeze or activate a source-zone bin before aborting.",
          ),
        );
      }

      const returnResult = await ports.inventory.postVirtualLocationTransferInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        movementKind: "putback",
        skuId: task.skuId,
        batchId: task.batchId,
        qualityStatus: "good",
        quantity: task.quantity,
        fromLocationType: "cart_user",
        fromLocationId: input.actorUserId,
        toLocationType: "bin",
        toLocationId: returnBin.id,
        operationReference: `putaway-task:${task.id}:abort`,
      });
      if (!returnResult.ok) {
        return returnResult;
      }
      nextSourceBinId = returnBin.id;

      if (task.expectedCommitmentId) {
        const released = await ports.inventory.releaseExpectedCommitmentInTx(transaction, {
          warehouseId: input.warehouseId,
          commitmentId: task.expectedCommitmentId,
        });
        if (!released.ok) {
          return released;
        }
        nextCommitmentId = null;
        nextTargetBinId = null;
        nextNeedsTargetBin = true;
      }
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, input.warehouseId, task.id, {
      status: "open",
      sourceBinId: nextSourceBinId,
      targetBinId: nextTargetBinId,
      expectedCommitmentId: nextCommitmentId,
      needsTargetBin: nextNeedsTargetBin,
      assignedToUserId: null,
      claimedAt: null,
      pickedUpAt: null,
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    return ok(updated);
  });
}

export async function reclaimPutawayTaskUseCase(
  ports: TasksAppPorts,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly taskId: string;
    readonly reasonCode: string;
    readonly reasonExplanation?: string | null;
  },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const guard = await requireTaskRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    SUPERVISOR_ROLES,
    "Only Warehouse Manager / Supervisor can reclaim putaway tasks.",
  );
  if (!guard.ok) {
    return guard;
  }

  const reason = validateTaskReasonCode({
    kind: "reclaim",
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation,
  });
  if (!reason.ok) {
    return reason;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireTaskRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      SUPERVISOR_ROLES,
      "Only Manager / Supervisor (warehouse_manager) can reclaim putaway tasks.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const task = await ports.tasks.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.taskId,
    );
    if (!task) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    if (task.taskType !== "putaway") {
      return err(
        createAppError("CONFLICT", "Only Putaway tasks can be reclaimed via the putaway workflow."),
      );
    }

    const check = assertTaskCanReclaim({ taskStatus: task.status });
    if (!check.ok) {
      return check;
    }

    let nextSourceBinId = task.sourceBinId;
    if (task.pickedUpAt !== null && task.assignedToUserId) {
      const returnBin = await ports.topology.findFallbackSourceZoneBinInTx(
        transaction,
        input.warehouseId,
        task.sourceBinId,
      );
      if (!returnBin) {
        return err(
          createAppError(
            "LOCATION_FROZEN",
            "No active unfrozen bin exists in the source zone. Unfreeze or activate a source-zone bin before reclaiming.",
          ),
        );
      }

      const returnResult = await ports.inventory.postVirtualLocationTransferInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        movementKind: "putback",
        skuId: task.skuId,
        batchId: task.batchId,
        qualityStatus: "good",
        quantity: task.quantity,
        fromLocationType: "cart_user",
        fromLocationId: task.assignedToUserId,
        toLocationType: "bin",
        toLocationId: returnBin.id,
        reasonCode: "putaway_reclaim",
        reasonExplanation: reason.value.reasonExplanation ?? reason.value.reasonCode,
        operationReference: `putaway-task:${task.id}:reclaim:${reason.value.reasonCode}`,
      });
      if (!returnResult.ok) {
        return returnResult;
      }
      nextSourceBinId = returnBin.id;
    }

    if (task.expectedCommitmentId) {
      const released = await ports.inventory.releaseExpectedCommitmentInTx(transaction, {
        warehouseId: input.warehouseId,
        commitmentId: task.expectedCommitmentId,
      });
      if (!released.ok) {
        return released;
      }
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, input.warehouseId, task.id, {
      status: "open",
      sourceBinId: nextSourceBinId,
      assignedToUserId: null,
      claimedAt: null,
      pickedUpAt: null,
      expectedCommitmentId: null,
      targetBinId: null,
      needsTargetBin: true,
      lastReclaimedByUserId: input.actorUserId,
      lastReclaimedAt: ports.now(),
      lastReclaimReasonCode: reason.value.reasonCode as PutawayReclaimReasonCode,
      lastReclaimReasonExplanation: reason.value.reasonExplanation,
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "Putaway task not found."));
    }
    return ok(updated);
  });
}
