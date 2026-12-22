import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { validateOutboundReasonCode } from "../domain";
import type { OutboundAppPorts } from "./ports";
import type { finalizeShortPickSchema, reportShortPickSchema } from "./schemas";
import type { OutboundOrderEntity } from "./types";

function getWarehouseLocalDateString(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export async function reportShortPickUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof reportShortPickSchema.parse>,
): Promise<
  Result<
    {
      readonly order: OutboundOrderEntity;
      readonly recountTaskId: string;
      readonly foundQuantity: number;
      readonly shortfallQuantity: number;
      readonly reallocatedQuantity: number;
      readonly uncoveredShortfallQuantity: number;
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
        "Active role Picker / Storekeeper is required to report Short-Pick.",
      ),
    );
  }

  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many outbound write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }

  if (!Number.isInteger(input.foundQuantity) || input.foundQuantity < 0) {
    return err(createAppError("VALIDATION_ERROR", "Found physical quantity must be >= 0."));
  }

  return ports.runInTransaction(async (transaction) => {
    // Strict lock order: warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    if (order.status === "cancelled") {
      return err(
        createAppError(
          "CONFLICT",
          "Order Cancelled: this picking task was cancelled by a supervisor.",
          { reason: "order_cancelled" },
        ),
      );
    }
    if (order.status !== "in_picking" || order.holdKind !== null) {
      return err(
        createAppError(
          "CONFLICT",
          `Order must be 'in_picking' with no active hold to report Short-Pick.`,
        ),
      );
    }

    const tasks = await ports.tasks.findByOutboundOrderIdInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["pick"],
    );
    const activePickTask = tasks.find((t) => t.status === "in_progress");
    if (!activePickTask || activePickTask.assignedToUserId !== actorUserId) {
      return err(
        createAppError(
          "FORBIDDEN",
          "Only the assigned Picker / Storekeeper can report Short-Pick.",
        ),
      );
    }

    const allocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["allocated_storage"],
    );
    const targetAllocation = allocations.find((a) => a.id === input.allocationId);
    if (!targetAllocation) {
      return err(createAppError("NOT_FOUND", "Allocated pick stop not found or already resolved."));
    }
    if (input.foundQuantity >= targetAllocation.quantity) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          `Found quantity (${input.foundQuantity}) must be strictly less than allocated quantity (${targetAllocation.quantity}) for Short-Pick.`,
        ),
      );
    }

    const shortfallQuantity = targetAllocation.quantity - input.foundQuantity;

    // Step 3 (tasks before locations): deduplicate <= 1 open blind_recount task per bin
    const recountTaskId = await ports.tasks.upsertBlindRecountTaskInTx(transaction, {
      id: ports.generateId(),
      warehouseId,
      sourceBinId: targetAllocation.locationId,
      outboundOrderId: order.id,
      createdByUserId: actorUserId,
    });

    // Step 4: transfer any positive foundQuantity BEFORE placing Soft Freeze on source Bin
    if (input.foundQuantity > 0) {
      if (targetAllocation.batchId) {
        const batch = await ports.catalog.findBatchByIdInTx(
          transaction,
          warehouseId,
          targetAllocation.batchId,
        );
        const todayDate = getWarehouseLocalDateString(ports.now(), warehouse.timezone);
        if (
          batch &&
          (batch.isHeld || (batch.expiryDate !== null && batch.expiryDate < todayDate))
        ) {
          return err(
            createAppError(
              "CONFLICT",
              batch.isHeld
                ? "Cannot pick units from a batch under Batch Hold."
                : "Cannot pick units from an expired batch.",
            ),
          );
        }
      }

      const picked = await ports.inventory.transferAllocatedToCartInTx(transaction, {
        warehouseId,
        actorUserId,
        sourceBinId: targetAllocation.locationId,
        skuId: targetAllocation.skuId,
        batchId: targetAllocation.batchId,
        quantity: input.foundQuantity,
        operationReference: `outbound_order:${order.id}`,
      });
      if (!picked.ok) return picked;

      await ports.allocations.insertAllocationsBatchInTx(transaction, [
        {
          id: ports.generateId(),
          warehouseId,
          outboundOrderId: order.id,
          outboundOrderLineId: targetAllocation.outboundOrderLineId,
          skuId: targetAllocation.skuId,
          batchId: targetAllocation.batchId,
          stage: "in_cart",
          locationType: "cart_user",
          locationId: actorUserId,
          quantity: input.foundQuantity,
        },
      ]);
    }

    // Step 5: release the unpicked shortfall reservation so future Step 8 audit write-offs are unblocked
    const released = await ports.inventory.releaseStockAllocationInTx(transaction, {
      warehouseId,
      actorUserId,
      binId: targetAllocation.locationId,
      skuId: targetAllocation.skuId,
      batchId: targetAllocation.batchId,
      quantity: shortfallQuantity,
    });
    if (!released.ok) return released;

    await ports.allocations.updateAllocationInTx(transaction, warehouseId, targetAllocation.id, {
      stage: "released",
    });

    // Step 6: place Soft Freeze on the source Bin
    const freezeResult = await ports.topology.applyAutomaticShortPickFreezeInTx?.(
      transaction,
      warehouseId,
      targetAllocation.locationId,
      actorUserId,
    );
    if (
      freezeResult &&
      typeof freezeResult === "object" &&
      "ok" in freezeResult &&
      !freezeResult.ok
    ) {
      return freezeResult;
    }

    // Step 7: partial-allowed automatic alternate-Bin FEFO/FIFO allocation for the shortfall
    const altResult = await ports.inventory.allocateStockFefoFifoInTx(transaction, {
      warehouseId,
      actorUserId,
      skuId: targetAllocation.skuId,
      requestedQuantity: shortfallQuantity,
      mode: "partial",
    });

    const reallocatedSlices = altResult.ok ? altResult.value.slices : [];
    const reallocatedQuantity = reallocatedSlices.reduce((sum, s) => sum + s.allocatedQuantity, 0);
    if (reallocatedSlices.length > 0) {
      await ports.allocations.insertAllocationsBatchInTx(
        transaction,
        reallocatedSlices.map((slice) => ({
          id: ports.generateId(),
          warehouseId,
          outboundOrderId: order.id,
          outboundOrderLineId: targetAllocation.outboundOrderLineId,
          skuId: targetAllocation.skuId,
          batchId: slice.batchId,
          stage: "allocated_storage",
          locationType: "bin",
          locationId: slice.binId,
          quantity: slice.allocatedQuantity,
        })),
      );
    }

    return ok({
      order,
      recountTaskId,
      foundQuantity: input.foundQuantity,
      shortfallQuantity,
      reallocatedQuantity,
      uncoveredShortfallQuantity: Math.max(0, shortfallQuantity - reallocatedQuantity),
    });
  });
}

export async function confirmPickShortShipUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof finalizeShortPickSchema.parse>,
): Promise<Result<OutboundOrderEntity, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "picker") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Picker / Storekeeper is required to confirm Short-Shipped.",
      ),
    );
  }

  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many outbound write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }

  const reasonResult = validateOutboundReasonCode({
    catalog: "short_ship",
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation ?? null,
  });
  if (!reasonResult.ok) return reasonResult;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    if (order.status !== "in_picking" || order.holdKind !== null) {
      return err(
        createAppError(
          "CONFLICT",
          `Order must be 'in_picking' with no active hold to confirm Short-Pick resolution.`,
        ),
      );
    }

    const pickTasks = await ports.tasks.findByOutboundOrderIdInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["pick"],
    );
    const activePickTask = pickTasks.find((t) => t.status === "in_progress");
    if (!activePickTask || activePickTask.assignedToUserId !== actorUserId) {
      return err(
        createAppError(
          "FORBIDDEN",
          "Only the Picker / Storekeeper assigned to this active picking task can confirm Short-Shipped.",
        ),
      );
    }

    const allocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["allocated_storage", "in_cart"],
    );
    const remainingStorage = allocations.filter((a) => a.stage === "allocated_storage");
    if (remainingStorage.length > 0) {
      return err(
        createAppError(
          "CONFLICT",
          "All remaining allocated picking stops must be processed before confirming Short-Shipped or zero-unit cancellation.",
        ),
      );
    }

    const totalCartUnits = allocations
      .filter((a) => a.stage === "in_cart")
      .reduce((sum, a) => sum + a.quantity, 0);

    const now = ports.now();
    if (totalCartUnits === 0) {
      await ports.tasks.cancelOpenPickTasksByOutboundOrderInTx(transaction, warehouseId, order.id);
      const mappedCancelReason =
        reasonResult.value.reasonCode === "damaged_on_shelf" ||
        reasonResult.value.reasonCode === "expired_on_shelf"
          ? "damaged_or_expired_lot"
          : "out_of_stock_unresolvable";
      const cancelled = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        status: "cancelled",
        cancelReasonCode: mappedCancelReason,
        cancelReasonExplanation: reasonResult.value.reasonExplanation,
        cancelledByUserId: actorUserId,
        cancelledAt: now,
      });
      if (!cancelled) return err(createAppError("NOT_FOUND", "Outbound order not found."));
      return ok(cancelled);
    }

    const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      isShortShipped: true,
      shortShipReasonCode: reasonResult.value.reasonCode,
      shortShipReasonExplanation: reasonResult.value.reasonExplanation,
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    return ok(updated);
  });
}
