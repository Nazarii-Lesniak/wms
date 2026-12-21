import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { assertOrderHasActiveHold, validateOutboundReasonCode } from "../domain";
import type { OutboundOrderEntity } from "../infrastructure";
import type { OutboundAppPorts } from "./ports";
import type { supervisorResolveHoldSchema } from "./schemas";

async function resolveQuarantineBinInTx(
  ports: OutboundAppPorts,
  transaction: unknown,
  warehouseId: string,
  requestedBinId?: string | null,
): Promise<Result<{ readonly id: string; readonly canonicalAddress: string }, AppError>> {
  const activeQuarantineBins = await ports.topology.listActiveBinsByZoneTypeInTx(
    transaction,
    warehouseId,
    "quarantine",
  );
  if (activeQuarantineBins.length === 0) {
    return err(
      createAppError(
        "CONFLICT",
        "Zero active unfrozen Quarantine Zone Bin locations exist. Activate or unfreeze a Quarantine Bin before resolving damaged or held units.",
        { reason: "quarantine_bin_unavailable" },
      ),
    );
  }
  if (requestedBinId) {
    const match = activeQuarantineBins.find((b) => b.id === requestedBinId);
    if (!match) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Selected Quarantine Bin must be active, unfrozen, and in a Quarantine Zone.",
        ),
      );
    }
    return ok(match);
  }
  const firstBin = activeQuarantineBins[0];
  if (!firstBin) {
    return err(createAppError("CONFLICT", "No eligible Quarantine Bin available."));
  }
  return ok(firstBin);
}

export async function resolveOutboundSupervisorHoldUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof supervisorResolveHoldSchema.parse>,
): Promise<Result<OutboundOrderEntity, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "warehouse_manager") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Warehouse Manager / Supervisor is required to resolve outbound holds.",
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
    catalog: "supervisor_resolution",
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation ?? null,
  });
  if (!reasonResult.ok) return reasonResult;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const hasHold = assertOrderHasActiveHold(order.status, order.holdKind);
    if (!hasHold.ok) return hasHold;

    const now = ports.now();
    const openDiscrepancies = await ports.discrepancies.listOpenByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
    );
    const activeAllocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["allocated_storage", "in_cart", "staged_packing", "staged_expedition"],
    );

    let chosenQuarantineBinId: string | null = null;
    const hasDamagedDiscrepancy = openDiscrepancies.some((d) => d.discrepancyKind === "damaged");
    const requiresQuarantineOnHold =
      hasDamagedDiscrepancy ||
      ((order.holdKind === "batch_hold" || order.holdKind === "expired_batch") &&
        input.action !== "reallocated_resumed");

    if (requiresQuarantineOnHold) {
      const quarBinResult = await resolveQuarantineBinInTx(
        ports,
        transaction,
        warehouseId,
        input.quarantineBinId,
      );
      if (!quarBinResult.ok) return quarBinResult;
      chosenQuarantineBinId = quarBinResult.value.id;
    }

    if (order.holdKind === "checker_discrepancy") {
      if (input.action === "reallocated_resumed") {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Checker discrepancy holds must be resolved by approving Short-Shipped or cancelling the order.",
          ),
        );
      }

      // Apply discrepancy dispositions (Quarantine for damaged, lost_and_found write-off for physical shortage)
      for (const disc of openDiscrepancies) {
        let remainingToDispose = disc.quantity;
        const matchingAllocations = activeAllocations.filter(
          (a) =>
            a.stage === "staged_packing" &&
            a.outboundOrderLineId === disc.outboundOrderLineId &&
            a.skuId === disc.skuId &&
            (a.batchId ?? null) === (disc.batchId ?? null),
        );

        for (const alloc of matchingAllocations) {
          if (remainingToDispose <= 0) break;
          const consumeQty = Math.min(alloc.quantity, remainingToDispose);
          remainingToDispose -= consumeQty;

          if (disc.discrepancyKind === "damaged" && chosenQuarantineBinId) {
            const moved = await ports.inventory.moveAllocatedToQuarantineInTx(transaction, {
              warehouseId,
              actorUserId,
              sourceLocationType: "bin",
              sourceLocationId: alloc.locationId,
              quarantineBinId: chosenQuarantineBinId,
              skuId: alloc.skuId,
              batchId: alloc.batchId,
              qualityStatus: "defect",
              quantity: consumeQty,
              reasonCode: "outbound_damaged_quarantine",
              reasonExplanation: reasonResult.value.reasonExplanation,
              operationReference: `outbound_order:${order.id}:discrepancy:${disc.id}`,
            });
            if (!moved.ok) return moved;
          } else {
            const writtenOff = await ports.inventory.writeOffAllocatedShortageInTx(transaction, {
              warehouseId,
              actorUserId,
              binId: alloc.locationId,
              skuId: alloc.skuId,
              batchId: alloc.batchId,
              quantity: consumeQty,
              reasonCode: "outbound_shortage_write_off",
              reasonExplanation: reasonResult.value.reasonExplanation,
              operationReference: `outbound_order:${order.id}:discrepancy:${disc.id}`,
            });
            if (!writtenOff.ok) return writtenOff;
          }

          if (consumeQty === alloc.quantity) {
            await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
              stage: disc.discrepancyKind === "damaged" ? "quarantined" : "written_off",
            });
          } else {
            await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
              quantity: alloc.quantity - consumeQty,
            });
          }
        }
      }

      const refreshedPackingAllocations = await ports.allocations.listByOrderInTxForUpdate(
        transaction,
        warehouseId,
        order.id,
        ["staged_packing"],
      );
      const remainingGoodUnits = refreshedPackingAllocations.reduce(
        (sum, a) => sum + a.quantity,
        0,
      );

      if (input.action === "approved_short_ship") {
        if (remainingGoodUnits <= 0) {
          return err(
            createAppError(
              "VALIDATION_ERROR",
              "Cannot approve Short-Shipped when zero good units remain; cancel the order instead.",
            ),
          );
        }
        await ports.discrepancies.resolveOpenByOrderInTx(transaction, warehouseId, order.id, {
          resolutionStatus: "resolved_short_ship",
          targetQuarantineBinId: chosenQuarantineBinId,
          resolvedByUserId: actorUserId,
          resolvedAt: now,
          resolutionReasonCode: reasonResult.value.reasonCode,
          resolutionReasonExplanation: reasonResult.value.reasonExplanation,
        });

        const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
          status: "checked",
          isShortShipped: true,
          shortShipReasonCode: "partial_stock_approved",
          holdKind: null,
          holdResolutionAction: "approved_short_ship",
          holdResolutionReasonCode: reasonResult.value.reasonCode,
          holdResolutionExplanation: reasonResult.value.reasonExplanation,
          holdResolvedByUserId: actorUserId,
          holdResolvedAt: now,
          checkedByUserId: actorUserId,
          checkedAt: now,
        });
        if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));
        return ok(updated);
      }

      // Cancelled after discrepancy -> spawn Putback Task for all remaining good units in Packing
      await ports.discrepancies.resolveOpenByOrderInTx(transaction, warehouseId, order.id, {
        resolutionStatus: "resolved_cancelled",
        targetQuarantineBinId: chosenQuarantineBinId,
        resolvedByUserId: actorUserId,
        resolvedAt: now,
        resolutionReasonCode: reasonResult.value.reasonCode,
        resolutionReasonExplanation: reasonResult.value.reasonExplanation,
      });

      for (const goodAlloc of refreshedPackingAllocations) {
        const suggestion = await ports.inventory.suggestAndCommitPutawayInTx(transaction, {
          warehouseId,
          actorUserId,
          skuId: goodAlloc.skuId,
          batchId: goodAlloc.batchId,
          qualityStatus: "good",
          quantity: goodAlloc.quantity,
          sourceReference: `outbound_cancel:${order.id}:${goodAlloc.id}`,
        });
        if (!suggestion.ok) return suggestion;

        await ports.tasks.insertOutboundTaskInTx(transaction, {
          id: ports.generateId(),
          warehouseId,
          taskType: "putback",
          status: "open",
          sourceOrigin: "outbound_cancel_staging",
          outboundOrderId: order.id,
          isVip: order.isVip,
          sourceBinId: goodAlloc.locationId,
          targetBinId: suggestion.value.targetBinId,
          expectedCommitmentId: suggestion.value.expectedCommitmentId,
          needsTargetBin: suggestion.value.needsTargetBin,
          skuId: goodAlloc.skuId,
          batchId: goodAlloc.batchId,
          quantity: goodAlloc.quantity,
          assignedToUserId: null,
          claimedAt: null,
          pickedUpAt: null,
          createdByUserId: actorUserId,
        });
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, goodAlloc.id, {
          stage: "putback_pending",
        });
      }

      const cancelled = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        status: "cancelled",
        holdKind: null,
        holdResolutionAction: "cancelled",
        holdResolutionReasonCode: reasonResult.value.reasonCode,
        holdResolutionExplanation: reasonResult.value.reasonExplanation,
        holdResolvedByUserId: actorUserId,
        holdResolvedAt: now,
        cancelReasonCode: "damaged_or_expired_lot",
        cancelledByUserId: actorUserId,
        cancelledAt: now,
      });
      if (!cancelled) return err(createAppError("NOT_FOUND", "Outbound order not found."));
      return ok(cancelled);
    }

    // Soft Freeze / Batch Hold / Expired Batch resolution (AC-03)
    if (input.action === "reallocated_resumed") {
      const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        holdKind: null,
        holdResolutionAction: "reallocated_resumed",
        holdResolutionReasonCode: reasonResult.value.reasonCode,
        holdResolutionExplanation: reasonResult.value.reasonExplanation,
        holdResolvedByUserId: actorUserId,
        holdResolvedAt: now,
      });
      if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));
      return ok(updated);
    }

    if (input.action === "approved_short_ship") {
      const transitUnits = activeAllocations
        .filter((a) => a.stage !== "allocated_storage")
        .reduce((sum, a) => sum + a.quantity, 0);
      if (transitUnits <= 0) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "At least 1 eligible picked unit is required to approve Short-Shipped.",
          ),
        );
      }
      for (const storageAlloc of activeAllocations.filter((a) => a.stage === "allocated_storage")) {
        await ports.inventory.releaseStockAllocationInTx(transaction, {
          warehouseId,
          actorUserId,
          binId: storageAlloc.locationId,
          skuId: storageAlloc.skuId,
          batchId: storageAlloc.batchId,
          quantity: storageAlloc.quantity,
        });
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, storageAlloc.id, {
          stage: "released",
        });
      }

      const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        holdKind: null,
        isShortShipped: true,
        shortShipReasonCode: "partial_stock_approved",
        holdResolutionAction: "approved_short_ship",
        holdResolutionReasonCode: reasonResult.value.reasonCode,
        holdResolutionExplanation: reasonResult.value.reasonExplanation,
        holdResolvedByUserId: actorUserId,
        holdResolvedAt: now,
      });
      if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));
      return ok(updated);
    }

    // Cancelled from Soft Freeze / Batch Hold / Expired Batch
    await ports.tasks.cancelOpenPickTasksByOutboundOrderInTx(transaction, warehouseId, order.id);
    await ports.parcels.updateParcelsStatusByOrderInTx(
      transaction,
      warehouseId,
      order.id,
      "voided",
    );

    for (const alloc of activeAllocations) {
      if (alloc.stage === "allocated_storage") {
        await ports.inventory.releaseStockAllocationInTx(transaction, {
          warehouseId,
          actorUserId,
          binId: alloc.locationId,
          skuId: alloc.skuId,
          batchId: alloc.batchId,
          quantity: alloc.quantity,
        });
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
          stage: "released",
        });
        continue;
      }

      if (
        chosenQuarantineBinId &&
        (order.holdKind === "batch_hold" || order.holdKind === "expired_batch")
      ) {
        const moved = await ports.inventory.moveAllocatedToQuarantineInTx(transaction, {
          warehouseId,
          actorUserId,
          sourceLocationType: alloc.locationType,
          sourceLocationId: alloc.locationId,
          quarantineBinId: chosenQuarantineBinId,
          skuId: alloc.skuId,
          batchId: alloc.batchId,
          qualityStatus: "quarantine",
          quantity: alloc.quantity,
          reasonCode: "outbound_hold_quarantine",
          reasonExplanation: reasonResult.value.reasonExplanation,
          operationReference: `outbound_order:${order.id}`,
        });
        if (!moved.ok) return moved;
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
          stage: "quarantined",
        });
      }
    }

    const cancelled = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      status: "cancelled",
      holdKind: null,
      holdResolutionAction: "cancelled",
      holdResolutionReasonCode: reasonResult.value.reasonCode,
      holdResolutionExplanation: reasonResult.value.reasonExplanation,
      holdResolvedByUserId: actorUserId,
      holdResolvedAt: now,
      cancelReasonCode: "damaged_or_expired_lot",
      cancelledByUserId: actorUserId,
      cancelledAt: now,
    });
    if (!cancelled) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    return ok(cancelled);
  });
}
