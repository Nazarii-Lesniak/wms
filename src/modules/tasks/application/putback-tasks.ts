import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { assertTaskCanAbort, assertTaskCanComplete, assertTaskCanPickup } from "../domain";
import type { TasksAppPorts, WarehouseTaskSnapshot } from "./ports";

async function enforceOutboundTaskRateLimit(
  ports: TasksAppPorts,
  warehouseId: string,
  actorUserId: string,
): Promise<Result<void, AppError>> {
  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId, "outbound_write");
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many task write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }
  return ok(undefined);
}

export async function pickupPutbackTaskUseCase(
  ports: TasksAppPorts,
  actorUserId: string,
  warehouseId: string,
  taskId: string,
  input?: { readonly scannedSourceBinId?: string },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "picker") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Picker / Storekeeper is required to pick up Putback stock.",
      ),
    );
  }

  const rateResult = await enforceOutboundTaskRateLimit(ports, warehouseId, actorUserId);
  if (!rateResult.ok) return rateResult;

  return ports.runInTransaction(async (transaction) => {
    // Acquire warehouse lock first to uphold global lock ordering (ADR-0003).
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Putback task not found."));
    if (task.taskType !== "putback") {
      return err(createAppError("CONFLICT", "Task is not a Putback Task."));
    }
    if (input?.scannedSourceBinId && input.scannedSourceBinId !== task.sourceBinId) {
      return err(
        createAppError(
          "CONFLICT",
          "Scanned staging bin does not match this Putback task's source staging bin.",
        ),
      );
    }

    const canPickup = assertTaskCanPickup({
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId,
      pickedUpAt: task.pickedUpAt,
    });
    if (!canPickup.ok) return canPickup;

    const transfer = ports.inventory.transferAllocatedToCartInTx
      ? await ports.inventory.transferAllocatedToCartInTx(transaction, {
          warehouseId,
          actorUserId,
          sourceBinId: task.sourceBinId,
          skuId: task.skuId,
          batchId: task.batchId,
          quantity: task.quantity,
          operationReference: `putback_task:${task.id}`,
          allowedSourceZoneTypes: ["packing", "expedition"],
        })
      : await ports.inventory.postVirtualLocationTransferInTx(transaction, {
          warehouseId,
          actorUserId,
          movementKind: "pick",
          skuId: task.skuId,
          batchId: task.batchId,
          qualityStatus: "good",
          quantity: task.quantity,
          fromLocationType: "bin",
          fromLocationId: task.sourceBinId,
          toLocationType: "cart_user",
          toLocationId: actorUserId,
          operationReference: `putback_task:${task.id}`,
        });
    if (!transfer.ok) return transfer;

    const updated = await ports.tasks.updateTaskInTx(transaction, warehouseId, task.id, {
      pickedUpAt: ports.now(),
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Putback task not found."));
    return ok(updated);
  });
}

export async function completePutbackTaskUseCase(
  ports: TasksAppPorts,
  actorUserId: string,
  warehouseId: string,
  taskId: string,
): Promise<
  Result<
    {
      readonly completedTask: WarehouseTaskSnapshot;
      readonly promotedTask: WarehouseTaskSnapshot | null;
      readonly promotedNextCartTask: WarehouseTaskSnapshot | null;
    },
    AppError
  >
> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "picker") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Picker / Storekeeper is required to complete Putback.",
      ),
    );
  }

  const rateResult = await enforceOutboundTaskRateLimit(ports, warehouseId, actorUserId);
  if (!rateResult.ok) return rateResult;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Putback task not found."));
    if (task.taskType !== "putback") {
      return err(createAppError("CONFLICT", "Task is not a Putback Task."));
    }

    const canComplete = assertTaskCanComplete({
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId,
      pickedUpAt: task.pickedUpAt,
      needsTargetBin: task.needsTargetBin,
      targetBinId: task.targetBinId,
    });
    if (!canComplete.ok) return canComplete;
    if (!task.targetBinId) {
      return err(createAppError("CONFLICT", "Target Storage Bin is required."));
    }

    // postVirtualLocationTransferInTx atomically marks expectedCommitmentId consumed.
    const transfer = await ports.inventory.postVirtualLocationTransferInTx(transaction, {
      warehouseId,
      actorUserId,
      movementKind: "putback",
      skuId: task.skuId,
      batchId: task.batchId,
      qualityStatus: "good",
      quantity: task.quantity,
      fromLocationType: "cart_user",
      fromLocationId: actorUserId,
      toLocationType: "bin",
      toLocationId: task.targetBinId,
      expectedCommitmentId: task.expectedCommitmentId,
      operationReference: `putback_task:${task.id}`,
      enforceStorageZone: true,
    });
    if (!transfer.ok) return transfer;

    const now = ports.now();
    const completed = await ports.tasks.updateTaskInTx(transaction, warehouseId, task.id, {
      status: "completed",
      completedAt: now,
    });
    if (!completed) return err(createAppError("NOT_FOUND", "Putback task not found."));

    if (task.outboundOrderId && ports.outboundLifecycle) {
      const originType = task.sourceOrigin === "outbound_cancel_cart" ? "cart_user" : "bin";
      const originId =
        task.sourceOrigin === "outbound_cancel_cart" ? actorUserId : task.sourceBinId;
      const lifecycleResult = await ports.outboundLifecycle.onPutbackCompletedInTx(
        transaction,
        warehouseId,
        task.outboundOrderId,
        task.skuId,
        task.batchId,
        originType,
        originId,
      );
      if (!lifecycleResult.ok) return lifecycleResult;
    }

    const promoted =
      (await ports.tasks.promoteNextBoundPendingPutbackInTx?.(
        transaction,
        warehouseId,
        actorUserId,
        now,
      )) ?? null;

    return ok({
      completedTask: completed,
      promotedTask: promoted,
      promotedNextCartTask: promoted,
    });
  });
}

export async function abortPutbackTaskUseCase(
  ports: TasksAppPorts,
  actorUserId: string,
  warehouseId: string,
  taskId: string,
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "picker") {
    return err(
      createAppError("FORBIDDEN", "Active role Picker / Storekeeper is required to abort Putback."),
    );
  }

  const rateResult = await enforceOutboundTaskRateLimit(ports, warehouseId, actorUserId);
  if (!rateResult.ok) return rateResult;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Putback task not found."));
    if (task.taskType !== "putback") {
      return err(
        createAppError("CONFLICT", "Only Putback tasks can be aborted via the Putback terminal."),
      );
    }

    const canAbort = assertTaskCanAbort({
      taskType: task.taskType,
      sourceOrigin: task.sourceOrigin,
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId,
    });
    if (!canAbort.ok) return canAbort;

    if (task.pickedUpAt !== null) {
      const returnTransfer = ports.inventory.transferCartToStagingBinInTx
        ? await ports.inventory.transferCartToStagingBinInTx(transaction, {
            warehouseId,
            actorUserId,
            destinationBinId: task.sourceBinId,
            skuId: task.skuId,
            batchId: task.batchId,
            quantity: task.quantity,
            operationReference: `putback_abort:${task.id}`,
          })
        : await ports.inventory.postVirtualLocationTransferInTx(transaction, {
            warehouseId,
            actorUserId,
            movementKind: "putback",
            skuId: task.skuId,
            batchId: task.batchId,
            qualityStatus: "good",
            quantity: task.quantity,
            fromLocationType: "cart_user",
            fromLocationId: actorUserId,
            toLocationType: "bin",
            toLocationId: task.sourceBinId,
            operationReference: `putback_abort:${task.id}`,
          });
      if (!returnTransfer.ok) return returnTransfer;
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, warehouseId, task.id, {
      status: "open",
      assignedToUserId: null,
      claimedAt: null,
      pickedUpAt: null,
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Putback task not found."));
    return ok(updated);
  });
}

export async function reassignCartPutbackTaskUseCase(
  ports: TasksAppPorts,
  actorUserId: string,
  warehouseId: string,
  taskId: string,
  input: {
    readonly targetWorkerUserId: string;
    readonly physicalHandoffConfirmed?: boolean;
  },
): Promise<Result<WarehouseTaskSnapshot, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "warehouse_manager") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Warehouse Manager / Supervisor is required to reassign cart-origin Putback tasks.",
      ),
    );
  }
  if (input.physicalHandoffConfirmed === false) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "Supervisor must confirm physical cart handoff before reassigning a cart-origin Putback task.",
      ),
    );
  }

  const rateResult = await enforceOutboundTaskRateLimit(ports, warehouseId, actorUserId);
  if (!rateResult.ok) return rateResult;

  const targetMember = await ports.requireWarehouseMember(input.targetWorkerUserId, warehouseId);
  if (!targetMember.ok || targetMember.value.activeRole !== "picker") {
    return err(
      createAppError(
        "CONFLICT",
        "Target worker must be an active warehouse member with the Picker / Storekeeper role.",
      ),
    );
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Putback task not found."));
    if (task.taskType !== "putback" || task.sourceOrigin !== "outbound_cancel_cart") {
      return err(
        createAppError("CONFLICT", "Only cart-origin Putback tasks can be cart-reassigned."),
      );
    }
    if (task.status !== "in_progress" && task.status !== "bound_pending") {
      return err(
        createAppError(
          "CONFLICT",
          `Cart-origin Putback task must be 'in_progress' or 'bound_pending' to reassign (current: '${task.status}').`,
        ),
      );
    }
    if (!task.assignedToUserId || task.assignedToUserId === input.targetWorkerUserId) {
      return err(
        createAppError("VALIDATION_ERROR", "Target worker must differ from current assignee."),
      );
    }

    const previousAssignee = task.assignedToUserId;
    const wasInProgress = task.status === "in_progress";

    const targetActive = await ports.tasks.findActiveTaskForWorkerInTx(
      transaction,
      warehouseId,
      input.targetWorkerUserId,
    );
    if (targetActive) {
      return err(
        createAppError(
          "CONFLICT",
          "Target Picker / Storekeeper already has an active in-progress floor task.",
        ),
      );
    }

    if (ports.inventory.transferBetweenVirtualCartsInTx) {
      const moved = await ports.inventory.transferBetweenVirtualCartsInTx(transaction, {
        warehouseId,
        actorUserId,
        fromCartUserId: previousAssignee,
        toCartUserId: input.targetWorkerUserId,
        skuId: task.skuId,
        batchId: task.batchId,
        quantity: task.quantity,
        reasonCode: "outbound_cart_handoff",
        operationReference: `putback_reassign:${task.id}`,
      });
      if (!moved.ok) return moved;
    }

    const now = ports.now();
    const updated = await ports.tasks.updateTaskInTx(transaction, warehouseId, task.id, {
      status: "in_progress",
      assignedToUserId: input.targetWorkerUserId,
      claimedAt: now,
      pickedUpAt: task.pickedUpAt ?? now,
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Putback task not found."));

    if (task.outboundOrderId && ports.outboundLifecycle?.onCartPutbackReassignedInTx) {
      const retargeted = await ports.outboundLifecycle.onCartPutbackReassignedInTx(
        transaction,
        warehouseId,
        task.outboundOrderId,
        task.skuId,
        task.batchId,
        previousAssignee,
        input.targetWorkerUserId,
      );
      if (!retargeted.ok) return retargeted;
    }

    if (wasInProgress) {
      await ports.tasks.promoteNextBoundPendingPutbackInTx?.(
        transaction,
        warehouseId,
        previousAssignee,
        now,
      );
    }

    return ok(updated);
  });
}
