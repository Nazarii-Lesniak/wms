import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import type { OutboundHoldKind } from "../domain";
import type { OutboundAppPorts } from "./ports";
import type { confirmPickStopSchema, dropOffPickToPackingSchema } from "./schemas";
import type { OutboundOrderAllocationEntity, OutboundOrderEntity } from "./types";

function resolveWarehouseLocalDate(timezone: string, now: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export async function recordPickTransferUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof confirmPickStopSchema.parse>,
): Promise<
  Result<
    {
      readonly order: OutboundOrderEntity;
      readonly movedQuantity: number;
      readonly reallocatedFallback: boolean;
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
        "Active role Picker / Storekeeper is required to record pick scans.",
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

  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    return err(createAppError("VALIDATION_ERROR", "Pick quantity must be a positive integer."));
  }

  return ports.runInTransaction(async (transaction) => {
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
          `Order must be 'in_picking' with no active hold (current: '${order.status}', hold: '${order.holdKind ?? "none"}').`,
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
          "Only the Picker / Storekeeper assigned to this active picking task can record scans.",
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
      return err(createAppError("NOT_FOUND", "Allocated pick stop not found or already picked."));
    }

    const bin = await ports.topology.findBinByIdInTxForUpdate(
      transaction,
      warehouseId,
      targetAllocation.locationId,
    );
    if (!bin) return err(createAppError("NOT_FOUND", "Source Bin not found."));

    if (input.scannedBinId) {
      if (targetAllocation.locationId !== input.scannedBinId) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Scanned Bin does not match the selected picking stop.",
          ),
        );
      }
    } else if (input.scannedBinBarcode) {
      if (
        bin.canonicalAddress !== input.scannedBinBarcode &&
        targetAllocation.locationId !== input.scannedBinBarcode
      ) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Scanned Bin does not match the selected picking stop.",
          ),
        );
      }
    }

    if (input.scannedSkuId) {
      if (targetAllocation.skuId !== input.scannedSkuId) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Scanned SKU does not match the expected SKU for this stop.",
          ),
        );
      }
    } else if (input.scannedItemBarcode) {
      const sku = await ports.catalog.findSkuByIdInTx(
        transaction,
        warehouseId,
        targetAllocation.skuId,
      );
      if (
        !sku ||
        (sku.skuCode !== input.scannedItemBarcode && sku.id !== input.scannedItemBarcode)
      ) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Scanned SKU does not match the expected SKU for this stop.",
          ),
        );
      }
    }
    if ((targetAllocation.batchId ?? null) !== (input.scannedBatchId ?? null)) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Scanned Batch does not match the allocated Batch for this stop.",
        ),
      );
    }
    if (input.quantity > targetAllocation.quantity) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          `Cannot pick ${input.quantity} units; stop only has ${targetAllocation.quantity} remaining allocated units.`,
        ),
      );
    }

    let blockedKind: OutboundHoldKind | null = null;
    if (!bin.isActive || bin.isFrozen) {
      blockedKind = "soft_freeze";
    } else if (targetAllocation.batchId) {
      const batch = await ports.catalog.findBatchByIdInTx(
        transaction,
        warehouseId,
        targetAllocation.batchId,
      );
      if (batch?.isHeld) {
        blockedKind = "batch_hold";
      } else if (
        batch?.expiryDate &&
        batch.expiryDate < resolveWarehouseLocalDate(warehouse.timezone, ports.now())
      ) {
        blockedKind = "expired_batch";
      }
    }

    if (blockedKind !== null) {
      // Lazy re-allocation on Soft Freeze, Batch Hold, or local expiry (AC-06, AC-16b/c)
      const released = await ports.inventory.releaseStockAllocationInTx(transaction, {
        warehouseId,
        actorUserId,
        binId: targetAllocation.locationId,
        skuId: targetAllocation.skuId,
        batchId: targetAllocation.batchId,
        quantity: targetAllocation.quantity,
      });
      if (!released.ok) return released;
      await ports.allocations.updateAllocationInTx(transaction, warehouseId, targetAllocation.id, {
        stage: "released",
      });

      const altResult = await ports.inventory.allocateStockFefoFifoInTx(transaction, {
        warehouseId,
        actorUserId,
        skuId: targetAllocation.skuId,
        requestedQuantity: targetAllocation.quantity,
        mode: "partial",
      });
      const allocatedAlt = altResult.ok
        ? altResult.value.slices.reduce((sum, s) => sum + s.allocatedQuantity, 0)
        : 0;
      if (altResult.ok && altResult.value.slices.length > 0) {
        await ports.allocations.insertAllocationsBatchInTx(
          transaction,
          altResult.value.slices.map((slice) => ({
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

      if (allocatedAlt >= targetAllocation.quantity) {
        return ok({ order, movedQuantity: 0, reallocatedFallback: true });
      }

      const holdReasonCode =
        blockedKind === "soft_freeze"
          ? "bin_soft_frozen"
          : blockedKind === "batch_hold"
            ? "batch_on_hold"
            : "batch_expired";
      const heldOrder = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        holdKind: blockedKind,
        holdReasonCode,
        holdSetByUserId: actorUserId,
        holdSetAt: ports.now(),
      });
      return ok({
        order: heldOrder ?? order,
        movedQuantity: 0,
        reallocatedFallback: true,
      });
    }

    const transferResult = await ports.inventory.transferAllocatedToCartInTx(transaction, {
      warehouseId,
      actorUserId,
      sourceBinId: targetAllocation.locationId,
      skuId: targetAllocation.skuId,
      batchId: targetAllocation.batchId,
      quantity: input.quantity,
      operationReference: `outbound_order:${order.id}`,
    });
    if (!transferResult.ok) return transferResult;

    if (input.quantity === targetAllocation.quantity) {
      await ports.allocations.updateAllocationInTx(transaction, warehouseId, targetAllocation.id, {
        stage: "in_cart",
        locationType: "cart_user",
        locationId: actorUserId,
      });
    } else {
      await ports.allocations.updateAllocationInTx(transaction, warehouseId, targetAllocation.id, {
        quantity: targetAllocation.quantity - input.quantity,
      });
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
          quantity: input.quantity,
        },
      ]);
    }

    return ok({ order, movedQuantity: input.quantity, reallocatedFallback: false });
  });
}

export async function dropoffOrderToPackingUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof dropOffPickToPackingSchema.parse>,
): Promise<Result<OutboundOrderEntity, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "picker") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Picker / Storekeeper is required to drop off picked orders.",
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

  return ports.runInTransaction(async (transaction) => {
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
          `Order must be 'in_picking' with no active hold before Packing drop-off (current: '${order.status}').`,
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
          "Only the Picker / Storekeeper assigned to this active picking task can drop it off.",
        ),
      );
    }

    const packingBin = await ports.topology.findBinByIdInTxForUpdate(
      transaction,
      warehouseId,
      input.packingBinId,
    );
    if (!packingBin?.isActive || packingBin.isFrozen || packingBin.zoneType !== "packing") {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Drop-off destination must be an active unfrozen Packing Zone Bin.",
          { packingBinId: input.packingBinId },
        ),
      );
    }

    const allAllocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["allocated_storage", "in_cart"],
    );
    const remainingStorage = allAllocations.filter((a) => a.stage === "allocated_storage");
    if (remainingStorage.length > 0) {
      return err(
        createAppError(
          "CONFLICT",
          "All allocated picking stops must be picked or resolved via Short-Pick before Packing drop-off.",
        ),
      );
    }

    const cartAllocations: readonly OutboundOrderAllocationEntity[] = allAllocations.filter(
      (a) => a.stage === "in_cart",
    );
    if (cartAllocations.length === 0) {
      return err(
        createAppError("CONFLICT", "Cannot drop off an order with zero picked units into Packing."),
      );
    }

    // Enforce AC-05: any shortfall below requested line quantities requires explicit Short-Shipped confirmation.
    if (!order.isShortShipped) {
      const orderLines = await ports.orders.listLinesByOrderInTxForUpdate(
        transaction,
        warehouseId,
        order.id,
      );
      const pickedByLine = new Map<string, number>();
      for (const allocation of cartAllocations) {
        pickedByLine.set(
          allocation.outboundOrderLineId,
          (pickedByLine.get(allocation.outboundOrderLineId) ?? 0) + allocation.quantity,
        );
      }
      const hasUncoveredShortfall = orderLines.some(
        (line) => (pickedByLine.get(line.id) ?? 0) < line.requestedQuantity,
      );
      if (hasUncoveredShortfall) {
        return err(
          createAppError(
            "CONFLICT",
            "Order has unpicked shortfall units; confirm Short-Shipped with a mandatory Reason Code before dropping off to Packing.",
          ),
        );
      }
    }

    for (const allocation of cartAllocations) {
      const moved = await ports.inventory.transferCartToStagingBinInTx(transaction, {
        warehouseId,
        actorUserId,
        cartUserId: allocation.locationId,
        destinationBinId: packingBin.id,
        skuId: allocation.skuId,
        batchId: allocation.batchId,
        quantity: allocation.quantity,
        operationReference: `outbound_order:${order.id}`,
      });
      if (!moved.ok) return moved;

      await ports.allocations.updateAllocationInTx(transaction, warehouseId, allocation.id, {
        stage: "staged_packing",
        locationType: "bin",
        locationId: packingBin.id,
      });
    }

    const now = ports.now();
    await ports.tasks.completePickTasksByOutboundOrderInTx?.(
      transaction,
      warehouseId,
      order.id,
      now,
    );

    const updatedOrder = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      status: "picked",
      pickedAt: now,
    });
    if (!updatedOrder) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    return ok(updatedOrder);
  });
}
