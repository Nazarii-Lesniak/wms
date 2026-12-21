import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { assertTaskCanAbort, assertTaskCanComplete, assertTaskCanPickup } from "../domain";
import type { TasksAppPorts, WarehouseTaskSnapshot } from "./ports";

export async function pickupPutbackTaskUseCase(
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
        "Active role Picker / Storekeeper is required to pick up Putback stock.",
      ),
    );
  }

  return ports.runInTransaction(async (transaction) => {
    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Putback task not found."));
    if (task.taskType !== "putback") {
      return err(createAppError("CONFLICT", "Task is not a Putback Task."));
    }

    const canPickup = assertTaskCanPickup({
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId,
      pickedUpAt: task.pickedUpAt,
    });
    if (!canPickup.ok) return canPickup;

    const transfer = await ports.inventory.postVirtualLocationTransferInTx(transaction, {
      warehouseId,
      actorUserId,
      movementKind: "putback",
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

  return ports.runInTransaction(async (transaction) => {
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

    if (task.expectedCommitmentId) {
      await ports.inventory.releaseExpectedCommitmentInTx(transaction, {
        warehouseId,
        commitmentId: task.expectedCommitmentId,
      });
    }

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
      await ports.outboundLifecycle.onPutbackCompletedInTx(
        transaction,
        warehouseId,
        task.outboundOrderId,
        task.skuId,
        task.batchId,
        originType,
        originId,
      );
    }

    const promoted =
      (await ports.tasks.promoteNextBoundPendingPutbackInTx?.(
        transaction,
        warehouseId,
        actorUserId,
        now,
      )) ?? null;

    return ok({ completedTask: completed, promotedTask: promoted });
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

  return ports.runInTransaction(async (transaction) => {
    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Putback task not found."));

    const canAbort = assertTaskCanAbort({
      taskType: task.taskType,
      sourceOrigin: task.sourceOrigin,
      taskStatus: task.status,
      assignedToUserId: task.assignedToUserId,
      actorUserId,
    });
    if (!canAbort.ok) return canAbort;

    if (task.pickedUpAt !== null) {
      const returnTransfer = await ports.inventory.postVirtualLocationTransferInTx(transaction, {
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
  input: { readonly targetWorkerUserId: string },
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

  return ports.runInTransaction(async (transaction) => {
    const task = await ports.tasks.findByIdInTxForUpdate(transaction, warehouseId, taskId);
    if (!task) return err(createAppError("NOT_FOUND", "Putback task not found."));
    if (task.taskType !== "putback" || task.sourceOrigin !== "outbound_cancel_cart") {
      return err(
        createAppError("CONFLICT", "Only cart-origin Putback tasks can be cart-reassigned."),
      );
    }
    if (!task.assignedToUserId || task.assignedToUserId === input.targetWorkerUserId) {
      return err(
        createAppError("VALIDATION_ERROR", "Target worker must differ from current assignee."),
      );
    }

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
        fromCartUserId: task.assignedToUserId,
        toCartUserId: input.targetWorkerUserId,
        skuId: task.skuId,
        batchId: task.batchId,
        quantity: task.quantity,
        reasonCode: "outbound_cart_handoff",
        operationReference: `putback_reassign:${task.id}`,
      });
      if (!moved.ok) return moved;
    }

    const updated = await ports.tasks.updateTaskInTx(transaction, warehouseId, task.id, {
      status: "in_progress",
      assignedToUserId: input.targetWorkerUserId,
      claimedAt: ports.now(),
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Putback task not found."));
    return ok(updated);
  });
}
