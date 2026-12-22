import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { assertOrderHasActiveHold, validateOutboundReasonCode } from "../domain";
import type { OutboundAppPorts } from "./ports";
import type { supervisorResolveHoldSchema } from "./schemas";
import type { OutboundOrderAllocationEntity, OutboundOrderEntity } from "./types";

function getWarehouseLocalDateString(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

async function isAllocationBatchBlockedInTx(
  ports: OutboundAppPorts,
  transaction: unknown,
  warehouseId: string,
  batchId: string | null,
  todayDate: string,
): Promise<boolean> {
  if (!batchId) return false;
  const batch = await ports.catalog.findBatchByIdInTx(transaction, warehouseId, batchId);
  if (!batch) return false;
  return batch.isHeld || (batch.expiryDate !== null && batch.expiryDate < todayDate);
}

async function spawnGroupedPutbackTasksInTx(
  ports: OutboundAppPorts,
  transaction: unknown,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly order: OutboundOrderEntity;
    readonly allocations: readonly OutboundOrderAllocationEntity[];
    readonly now: Date;
  },
): Promise<Result<void, AppError>> {
  const activeCartTaskSpawnedByWorker = new Set<string>();
  const transitGroups = new Map<
    string,
    {
      readonly locationType: "bin" | "cart_user";
      readonly locationId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      quantity: number;
      readonly allocationIds: string[];
    }
  >();

  for (const allocation of input.allocations) {
    const key = `${allocation.locationType}:${allocation.locationId}:${allocation.skuId}:${allocation.batchId ?? "null"}`;
    const existing = transitGroups.get(key);
    if (existing) {
      existing.quantity += allocation.quantity;
      existing.allocationIds.push(allocation.id);
    } else {
      transitGroups.set(key, {
        locationType: allocation.locationType,
        locationId: allocation.locationId,
        skuId: allocation.skuId,
        batchId: allocation.batchId,
        quantity: allocation.quantity,
        allocationIds: [allocation.id],
      });
    }
  }

  for (const group of transitGroups.values()) {
    const suggestion = await ports.inventory.suggestAndCommitPutawayInTx(transaction, {
      warehouseId: input.warehouseId,
      actorUserId: input.actorUserId,
      skuId: group.skuId,
      batchId: group.batchId,
      qualityStatus: "good",
      quantity: group.quantity,
      sourceReference: `outbound_hold_cancel:${input.order.id}:${group.skuId}`,
    });
    if (!suggestion.ok) return suggestion;

    const isCartOrigin = group.locationType === "cart_user";
    let taskStatus: "open" | "in_progress" | "bound_pending" = "open";
    let assignedToUserId: string | null = null;
    let claimedAt: Date | null = null;
    let pickedUpAt: Date | null = null;

    if (isCartOrigin) {
      assignedToUserId = group.locationId;
      if (!activeCartTaskSpawnedByWorker.has(group.locationId)) {
        taskStatus = "in_progress";
        claimedAt = input.now;
        pickedUpAt = input.now;
        activeCartTaskSpawnedByWorker.add(group.locationId);
      } else {
        taskStatus = "bound_pending";
      }
    }

    await ports.tasks.insertOutboundTaskInTx(transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      taskType: "putback",
      status: taskStatus,
      sourceOrigin: isCartOrigin ? "outbound_cancel_cart" : "outbound_cancel_staging",
      outboundOrderId: input.order.id,
      isVip: input.order.isVip,
      sourceBinId: isCartOrigin ? null : group.locationId,
      targetBinId: suggestion.value.targetBinId,
      expectedCommitmentId: suggestion.value.expectedCommitmentId,
      needsTargetBin: suggestion.value.needsTargetBin,
      skuId: group.skuId,
      batchId: group.batchId,
      quantity: group.quantity,
      assignedToUserId,
      claimedAt,
      pickedUpAt,
      createdByUserId: input.actorUserId,
    });

    for (const allocationId of group.allocationIds) {
      await ports.allocations.updateAllocationInTx(transaction, input.warehouseId, allocationId, {
        stage: "putback_pending",
      });
    }
  }

  return ok(undefined);
}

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

  let validatedShortShipReason: {
    readonly reasonCode: string;
    readonly reasonExplanation: string | null;
  } | null = null;
  if (input.shortShipReasonCode) {
    const shortShipCheck = validateOutboundReasonCode({
      catalog: "short_ship",
      reasonCode: input.shortShipReasonCode,
      reasonExplanation: input.reasonExplanation ?? null,
    });
    if (!shortShipCheck.ok) return shortShipCheck;
    validatedShortShipReason = shortShipCheck.value;
  }

  let validatedCancelReason: {
    readonly reasonCode: string;
    readonly reasonExplanation: string | null;
  } | null = null;
  if (input.cancelReasonCode) {
    const cancelCheck = validateOutboundReasonCode({
      catalog: "cancel",
      reasonCode: input.cancelReasonCode,
      reasonExplanation: input.reasonExplanation ?? null,
    });
    if (!cancelCheck.ok) return cancelCheck;
    validatedCancelReason = cancelCheck.value;
  }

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

      // Apply discrepancy dispositions with mutable per-allocation remaining quantities so multiple discrepancies do not overwrite stale values.
      const remainingByAllocationId = new Map<string, number>();
      for (const allocation of activeAllocations) {
        if (allocation.stage === "staged_packing") {
          remainingByAllocationId.set(allocation.id, allocation.quantity);
        }
      }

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
          const currentRemaining = remainingByAllocationId.get(alloc.id) ?? 0;
          if (currentRemaining <= 0) continue;
          const consumedQuantity = Math.min(currentRemaining, remainingToDispose);
          remainingToDispose -= consumedQuantity;
          const nextRemaining = currentRemaining - consumedQuantity;
          remainingByAllocationId.set(alloc.id, nextRemaining);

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
              quantity: consumedQuantity,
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
              quantity: consumedQuantity,
              reasonCode: "outbound_shortage_write_off",
              reasonExplanation: reasonResult.value.reasonExplanation,
              operationReference: `outbound_order:${order.id}:discrepancy:${disc.id}`,
            });
            if (!writtenOff.ok) return writtenOff;
          }

          if (nextRemaining === 0) {
            await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
              stage: disc.discrepancyKind === "damaged" ? "quarantined" : "written_off",
            });
          } else {
            await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
              quantity: nextRemaining,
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
          shortShipReasonCode: validatedShortShipReason?.reasonCode ?? "partial_stock_approved",
          shortShipReasonExplanation:
            validatedShortShipReason?.reasonExplanation ?? reasonResult.value.reasonExplanation,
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

      // Cancelled after discrepancy -> spawn grouped Putback Task for all remaining good units in Packing
      await ports.discrepancies.resolveOpenByOrderInTx(transaction, warehouseId, order.id, {
        resolutionStatus: "resolved_cancelled",
        targetQuarantineBinId: chosenQuarantineBinId,
        resolvedByUserId: actorUserId,
        resolvedAt: now,
        resolutionReasonCode: reasonResult.value.reasonCode,
        resolutionReasonExplanation: reasonResult.value.reasonExplanation,
      });

      const spawned = await spawnGroupedPutbackTasksInTx(ports, transaction, {
        warehouseId,
        actorUserId,
        order,
        allocations: refreshedPackingAllocations,
        now,
      });
      if (!spawned.ok) return spawned;

      const cancelled = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        status: "cancelled",
        holdKind: null,
        holdResolutionAction: "cancelled",
        holdResolutionReasonCode: reasonResult.value.reasonCode,
        holdResolutionExplanation: reasonResult.value.reasonExplanation,
        holdResolvedByUserId: actorUserId,
        holdResolvedAt: now,
        cancelReasonCode: validatedCancelReason?.reasonCode ?? "damaged_or_expired_lot",
        cancelReasonExplanation:
          validatedCancelReason?.reasonExplanation ?? reasonResult.value.reasonExplanation,
        cancelledByUserId: actorUserId,
        cancelledAt: now,
      });
      if (!cancelled) return err(createAppError("NOT_FOUND", "Outbound order not found."));
      return ok(cancelled);
    }

    const todayDate = getWarehouseLocalDateString(now, warehouse.timezone);

    // Soft Freeze / Batch Hold / Expired Batch resolution (AC-03)
    if (input.action === "reallocated_resumed") {
      // Re-validate every active allocation's bin and batch; if a storage allocation is still blocked, attempt FEFO/FIFO reallocation.
      for (const alloc of activeAllocations) {
        if (alloc.stage === "allocated_storage") {
          const bin = await ports.topology.findBinByIdInTxForUpdate(
            transaction,
            warehouseId,
            alloc.locationId,
          );
          const batchBlocked = await isAllocationBatchBlockedInTx(
            ports,
            transaction,
            warehouseId,
            alloc.batchId,
            todayDate,
          );
          if (!bin?.isActive || bin.isFrozen || batchBlocked) {
            const released = await ports.inventory.releaseStockAllocationInTx(transaction, {
              warehouseId,
              actorUserId,
              binId: alloc.locationId,
              skuId: alloc.skuId,
              batchId: alloc.batchId,
              quantity: alloc.quantity,
            });
            if (!released.ok) return released;
            await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
              stage: "released",
            });
            const reallocated = await ports.inventory.allocateStockFefoFifoInTx(transaction, {
              warehouseId,
              actorUserId,
              skuId: alloc.skuId,
              requestedQuantity: alloc.quantity,
              mode: "all_or_nothing",
            });
            if (!reallocated.ok) {
              return err(
                createAppError(
                  "CONFLICT",
                  "Blocking Soft Freeze / Batch Hold / Expiry condition is still active and alternate eligible stock is insufficient to resume.",
                ),
              );
            }
            await ports.allocations.insertAllocationsBatchInTx(
              transaction,
              reallocated.value.slices.map((slice) => ({
                id: ports.generateId(),
                warehouseId,
                outboundOrderId: order.id,
                outboundOrderLineId: alloc.outboundOrderLineId,
                skuId: alloc.skuId,
                batchId: slice.batchId,
                stage: "allocated_storage" as const,
                locationType: "bin" as const,
                locationId: slice.binId,
                quantity: slice.allocatedQuantity,
              })),
            );
          }
        } else {
          const batchBlocked = await isAllocationBatchBlockedInTx(
            ports,
            transaction,
            warehouseId,
            alloc.batchId,
            todayDate,
          );
          if (batchBlocked) {
            return err(
              createAppError(
                "CONFLICT",
                "Cannot resume order while transit units remain under Batch Hold or expired; lift the hold or choose Short-Ship / Cancel.",
              ),
            );
          }
        }
      }

      // When resuming an In Picking hold, also re-allocate any shortfalls whose storage allocations were already released when the hold tripped.
      if (order.status === "in_picking") {
        const orderLines = await ports.orders.listLinesByOrderInTxForUpdate(
          transaction,
          warehouseId,
          order.id,
        );
        const coveredByLineId = new Map<string, number>();
        for (const alloc of activeAllocations) {
          if (alloc.stage === "allocated_storage" || alloc.stage === "in_cart") {
            coveredByLineId.set(
              alloc.outboundOrderLineId,
              (coveredByLineId.get(alloc.outboundOrderLineId) ?? 0) + alloc.quantity,
            );
          }
        }
        for (const line of orderLines) {
          const coveredQuantity = coveredByLineId.get(line.id) ?? 0;
          const deficitQuantity = line.requestedQuantity - coveredQuantity;
          if (deficitQuantity <= 0) continue;

          const reallocated = await ports.inventory.allocateStockFefoFifoInTx(transaction, {
            warehouseId,
            actorUserId,
            skuId: line.skuId,
            requestedQuantity: deficitQuantity,
            mode: "all_or_nothing",
          });
          if (!reallocated.ok) {
            return err(
              createAppError(
                "CONFLICT",
                "Blocking Soft Freeze / Batch Hold / Expiry condition is still active and alternate eligible stock is insufficient to resume.",
              ),
            );
          }
          await ports.allocations.insertAllocationsBatchInTx(
            transaction,
            reallocated.value.slices.map((slice) => ({
              id: ports.generateId(),
              warehouseId,
              outboundOrderId: order.id,
              outboundOrderLineId: line.id,
              skuId: line.skuId,
              batchId: slice.batchId,
              stage: "allocated_storage" as const,
              locationType: "bin" as const,
              locationId: slice.binId,
              quantity: slice.allocatedQuantity,
            })),
          );
        }
      }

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
      // Quarantine any held/expired transit lots and count only eligible remaining transit units.
      const transitAllocations = activeAllocations.filter((a) => a.stage !== "allocated_storage");
      let eligibleTransitUnits = 0;
      for (const alloc of transitAllocations) {
        const batchBlocked =
          (order.holdKind === "batch_hold" || order.holdKind === "expired_batch") &&
          (await isAllocationBatchBlockedInTx(
            ports,
            transaction,
            warehouseId,
            alloc.batchId,
            todayDate,
          ));
        if (batchBlocked) {
          if (!chosenQuarantineBinId) {
            return err(
              createAppError(
                "CONFLICT",
                "Active Quarantine Bin is required to quarantine held or expired transit units.",
              ),
            );
          }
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
        } else {
          eligibleTransitUnits += alloc.quantity;
        }
      }

      if (eligibleTransitUnits <= 0) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "At least 1 eligible picked unit is required to approve Short-Shipped.",
          ),
        );
      }

      for (const storageAlloc of activeAllocations.filter((a) => a.stage === "allocated_storage")) {
        const released = await ports.inventory.releaseStockAllocationInTx(transaction, {
          warehouseId,
          actorUserId,
          binId: storageAlloc.locationId,
          skuId: storageAlloc.skuId,
          batchId: storageAlloc.batchId,
          quantity: storageAlloc.quantity,
        });
        if (!released.ok) return released;
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, storageAlloc.id, {
          stage: "released",
        });
      }

      const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        holdKind: null,
        isShortShipped: true,
        shortShipReasonCode: validatedShortShipReason?.reasonCode ?? "partial_stock_approved",
        shortShipReasonExplanation:
          validatedShortShipReason?.reasonExplanation ?? reasonResult.value.reasonExplanation,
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

    const goodTransitForPutback: OutboundOrderAllocationEntity[] = [];

    for (const alloc of activeAllocations) {
      if (alloc.stage === "allocated_storage") {
        const released = await ports.inventory.releaseStockAllocationInTx(transaction, {
          warehouseId,
          actorUserId,
          binId: alloc.locationId,
          skuId: alloc.skuId,
          batchId: alloc.batchId,
          quantity: alloc.quantity,
        });
        if (!released.ok) return released;
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, alloc.id, {
          stage: "released",
        });
        continue;
      }

      const batchBlocked =
        (order.holdKind === "batch_hold" || order.holdKind === "expired_batch") &&
        (await isAllocationBatchBlockedInTx(
          ports,
          transaction,
          warehouseId,
          alloc.batchId,
          todayDate,
        ));

      if (chosenQuarantineBinId && batchBlocked) {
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
      } else {
        goodTransitForPutback.push(alloc);
      }
    }

    if (goodTransitForPutback.length > 0) {
      const spawned = await spawnGroupedPutbackTasksInTx(ports, transaction, {
        warehouseId,
        actorUserId,
        order,
        allocations: goodTransitForPutback,
        now,
      });
      if (!spawned.ok) return spawned;
    }

    const cancelled = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      status: "cancelled",
      holdKind: null,
      holdResolutionAction: "cancelled",
      holdResolutionReasonCode: reasonResult.value.reasonCode,
      holdResolutionExplanation: reasonResult.value.reasonExplanation,
      holdResolvedByUserId: actorUserId,
      holdResolvedAt: now,
      cancelReasonCode: validatedCancelReason?.reasonCode ?? "damaged_or_expired_lot",
      cancelReasonExplanation:
        validatedCancelReason?.reasonExplanation ?? reasonResult.value.reasonExplanation,
      cancelledByUserId: actorUserId,
      cancelledAt: now,
    });
    if (!cancelled) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    return ok(cancelled);
  });
}
