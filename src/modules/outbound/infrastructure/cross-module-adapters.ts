import { and, eq, inArray, sql } from "drizzle-orm";
import {
  allocateStockFefoFifoInTx,
  releaseStockAllocationInTx,
  suggestAndCommitPutawayInTx,
} from "@/modules/inventory";
import type { OutboundTaskLifecyclePort } from "@/modules/tasks";
import type { ZoneType } from "@/modules/topology";
import {
  batches,
  bins,
  outboundOrderAllocations,
  outboundOrderLines,
  outboundOrders,
  warehouses,
  warehouseTasks,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { createAppError, err, ok, type Result } from "@/shared/errors";
import { generateUuidV7 } from "@/shared/ids";
import { OutboundAllocationRepository } from "./outbound-allocation-repository";
import { OutboundDiscrepancyRepository } from "./outbound-discrepancy-repository";
import { OutboundOrderRepository } from "./outbound-order-repository";
import { toDrizzleTransaction } from "./types";

export async function relocateOutboundAllocatedStockInTx(
  transaction: unknown,
  input: {
    readonly warehouseId: string;
    readonly sourceBinId: string;
    readonly destinationBinId: string;
    readonly skuId: string;
    readonly batchId: string | null;
    readonly qualityStatus: "good" | "defect" | "quarantine";
    readonly relocatedQuantity: number;
    readonly actorUserId: string;
  },
): Promise<Result<void, ReturnType<typeof createAppError>>> {
  if (input.qualityStatus !== "good" || input.relocatedQuantity <= 0) {
    return ok(undefined);
  }

  const allocationRepo = new OutboundAllocationRepository();
  const rows = await allocationRepo.listActiveStorageAllocationsOldestFirstInTxForUpdate(
    transaction,
    input.warehouseId,
    input.sourceBinId,
    input.skuId,
    input.batchId,
  );

  if (rows.some((row) => row.orderStatus === "in_picking")) {
    return err(
      createAppError(
        "CONFLICT",
        "Cannot manually move stock currently allocated to an active In Picking outbound order.",
        { reason: "outbound_in_picking_allocated_block" },
      ),
    );
  }

  const allocatedRows = rows.filter((row) => row.orderStatus === "allocated");
  let remainingToRelocate = input.relocatedQuantity;

  for (const row of allocatedRows) {
    if (remainingToRelocate <= 0) break;

    if (row.quantity <= remainingToRelocate) {
      await allocationRepo.updateAllocationInTx(transaction, input.warehouseId, row.id, {
        locationId: input.destinationBinId,
      });
      remainingToRelocate -= row.quantity;
    } else {
      await allocationRepo.updateAllocationInTx(transaction, input.warehouseId, row.id, {
        quantity: row.quantity - remainingToRelocate,
      });
      await allocationRepo.insertAllocationsBatchInTx(transaction, [
        {
          id: generateUuidV7(),
          warehouseId: input.warehouseId,
          outboundOrderId: row.outboundOrderId,
          outboundOrderLineId: row.outboundOrderLineId,
          skuId: row.skuId,
          batchId: row.batchId,
          stage: "allocated_storage",
          locationType: "bin",
          locationId: input.destinationBinId,
          quantity: remainingToRelocate,
        },
      ]);
      remainingToRelocate = 0;
    }
  }

  return ok(undefined);
}

export async function inspectOutboundBinOccupancyInTx(
  transaction: unknown,
  warehouseId: string,
  binId: string,
): Promise<boolean> {
  const allocationRepo = new OutboundAllocationRepository();
  const count = await allocationRepo.countActiveReferencesInTx(
    transaction,
    warehouseId,
    "bin",
    binId,
  );
  return count > 0;
}

export async function inspectOutboundZoneTypeLastBinGuardInTx(
  transaction: unknown,
  warehouseId: string,
  zoneType: ZoneType,
  remainingActiveUnfrozenCount: number,
): Promise<{ readonly blocked: boolean; readonly message?: string }> {
  if (remainingActiveUnfrozenCount > 0) {
    return { blocked: false };
  }

  if (zoneType === "packing" || zoneType === "expedition") {
    const inFlight =
      await new OutboundAllocationRepository().countInFlightOrdersForStagingZoneTypeInTx(
        transaction,
        warehouseId,
      );
    if (inFlight > 0) {
      return {
        blocked: true,
        message: `Cannot deactivate or Soft Freeze the last active '${zoneType}' Bin while ${inFlight} in-flight outbound order(s) exist.`,
      };
    }
  }

  if (zoneType === "quarantine") {
    const openDiscrepancies =
      await new OutboundDiscrepancyRepository().countOpenDiscrepanciesInWarehouseInTx(
        transaction,
        warehouseId,
      );
    if (openDiscrepancies > 0) {
      return {
        blocked: true,
        message: `Cannot deactivate or Soft Freeze the last active 'quarantine' Bin while ${openDiscrepancies} open Checker discrepancy hold(s) exist.`,
      };
    }
  }

  return { blocked: false };
}

export async function hasOutboundReferencesForSkuInTx(
  transaction: unknown,
  warehouseId: string,
  skuId: string,
): Promise<{ readonly hasOpenDocuments: boolean; readonly hasDocumentReferences: boolean }> {
  const tx = toDrizzleTransaction(transaction);
  const rows = await tx
    .select({
      orderStatus: outboundOrders.status,
    })
    .from(outboundOrderLines)
    .innerJoin(
      outboundOrders,
      and(
        eq(outboundOrders.warehouseId, outboundOrderLines.warehouseId),
        eq(outboundOrders.id, outboundOrderLines.outboundOrderId),
      ),
    )
    .where(
      and(eq(outboundOrderLines.warehouseId, warehouseId), eq(outboundOrderLines.skuId, skuId)),
    );

  const hasOpenDocuments = rows.some(
    (r) => r.orderStatus !== "shipped" && r.orderStatus !== "cancelled",
  );
  return {
    hasOpenDocuments,
    hasDocumentReferences: rows.length > 0,
  };
}

export async function hasOutboundReferencesForPackagingInTx(
  transaction: unknown,
  warehouseId: string,
  packagingId: string,
): Promise<boolean> {
  const tx = toDrizzleTransaction(transaction);
  const rows = await tx
    .select({ id: outboundOrderLines.id })
    .from(outboundOrderLines)
    .where(
      and(
        eq(outboundOrderLines.warehouseId, warehouseId),
        eq(outboundOrderLines.skuPackagingId, packagingId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function hasOutboundReferencesForBatchInTx(
  transaction: unknown,
  warehouseId: string,
  batchId: string,
): Promise<boolean> {
  const tx = toDrizzleTransaction(transaction);
  const rows = await tx
    .select({ id: outboundOrderAllocations.id })
    .from(outboundOrderAllocations)
    .where(
      and(
        eq(outboundOrderAllocations.warehouseId, warehouseId),
        eq(outboundOrderAllocations.batchId, batchId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function hasOutboundReferencesForPartnerInTx(
  transaction: unknown,
  warehouseId: string,
  partnerId: string,
): Promise<boolean> {
  const tx = toDrizzleTransaction(transaction);
  const rows = await tx
    .select({ id: outboundOrders.id })
    .from(outboundOrders)
    .where(
      and(eq(outboundOrders.warehouseId, warehouseId), eq(outboundOrders.partnerId, partnerId)),
    )
    .limit(1);
  return rows.length > 0;
}

export const outboundTaskLifecycleProvider: OutboundTaskLifecyclePort = {
  async onPickTaskClaimedInTx(transaction, warehouseId, outboundOrderId, pickerUserId) {
    const orderRepo = new OutboundOrderRepository();
    const allocRepo = new OutboundAllocationRepository();
    const tx = toDrizzleTransaction(transaction);
    const order = await orderRepo.findByIdInTxForUpdate(transaction, warehouseId, outboundOrderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    if (order.status !== "allocated") {
      return err(
        createAppError(
          "CONFLICT",
          `Outbound order must be 'allocated' to start picking (current: '${order.status}').`,
        ),
      );
    }

    const whRows = await tx
      .select({ timezone: warehouses.timezone })
      .from(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .limit(1);
    const todayDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: whRows[0]?.timezone ?? "Europe/Kyiv",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    // AC-06 / AC-16b/c: re-validate live Soft Freeze, Batch Hold, and warehouse-local expiry on claim.
    const storageAllocations = await allocRepo.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      outboundOrderId,
      ["allocated_storage"],
    );
    let detectedHoldKind: "soft_freeze" | "batch_hold" | "expired_batch" | null = null;

    for (const alloc of storageAllocations) {
      const binRows = await tx
        .select({ isActive: bins.isActive, isFrozen: bins.isFrozen })
        .from(bins)
        .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, alloc.locationId)))
        .limit(1);
      const binRow = binRows[0];
      let stopHold: "soft_freeze" | "batch_hold" | "expired_batch" | null = null;
      if (!binRow?.isActive || binRow.isFrozen) {
        stopHold = "soft_freeze";
      } else if (alloc.batchId) {
        const batchRows = await tx
          .select({ isHeld: batches.isHeld, expiryDate: batches.expiryDate })
          .from(batches)
          .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, alloc.batchId)))
          .limit(1);
        const batchRow = batchRows[0];
        if (batchRow?.isHeld) {
          stopHold = "batch_hold";
        } else if (batchRow?.expiryDate && batchRow.expiryDate < todayDate) {
          stopHold = "expired_batch";
        }
      }

      if (stopHold) {
        const released = await releaseStockAllocationInTx(transaction as DatabaseTransaction, {
          warehouseId,
          slices: [
            {
              binId: alloc.locationId,
              skuId: alloc.skuId,
              batchId: alloc.batchId,
              qualityStatus: "good",
              quantity: alloc.quantity,
            },
          ],
        });
        if (!released.ok) return released;
        await allocRepo.updateAllocationInTx(transaction, warehouseId, alloc.id, {
          stage: "released",
        });

        const alt = await allocateStockFefoFifoInTx(transaction as DatabaseTransaction, {
          warehouseId,
          skuId: alloc.skuId,
          quantity: alloc.quantity,
          mode: "partial",
        });
        const slices = alt.ok ? alt.value.slices : [];
        const reallocatedQuantity = slices.reduce((sum, s) => sum + s.quantity, 0);
        if (slices.length > 0) {
          await allocRepo.insertAllocationsBatchInTx(
            transaction,
            slices.map((s) => ({
              id: generateUuidV7(),
              warehouseId,
              outboundOrderId,
              outboundOrderLineId: alloc.outboundOrderLineId,
              skuId: alloc.skuId,
              batchId: s.batchId,
              stage: "allocated_storage" as const,
              locationType: "bin" as const,
              locationId: s.binId,
              quantity: s.quantity,
            })),
          );
        }
        if (reallocatedQuantity < alloc.quantity && !detectedHoldKind) {
          detectedHoldKind = stopHold;
        }
      }
    }

    const now = new Date();
    await orderRepo.updateOrderInTx(transaction, warehouseId, outboundOrderId, {
      status: "in_picking",
      pickingStartedAt: now,
      ...(detectedHoldKind
        ? {
            holdKind: detectedHoldKind,
            holdSetByUserId: pickerUserId,
            holdSetAt: now,
          }
        : {}),
    });
    return ok(undefined);
  },

  async onPickTaskReclaimedEmptyInTx(transaction, warehouseId, outboundOrderId) {
    const orderRepo = new OutboundOrderRepository();
    const updatedOrder = await orderRepo.updateOrderInTx(
      transaction,
      warehouseId,
      outboundOrderId,
      {
        status: "allocated",
        pickingStartedAt: null,
      },
    );
    return ok({ order: updatedOrder, spawnedPutbackTasks: [] });
  },

  async onPickTaskReclaimedWithCartInTx(transaction, warehouseId, outboundOrderId, input) {
    const orderRepo = new OutboundOrderRepository();
    const allocRepo = new OutboundAllocationRepository();
    const tx = toDrizzleTransaction(transaction);
    const order = await orderRepo.findByIdInTxForUpdate(transaction, warehouseId, outboundOrderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const activeAllocations = await allocRepo.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      outboundOrderId,
      ["allocated_storage", "in_cart"],
    );

    const now = new Date();
    const cartGroups = new Map<
      string,
      {
        readonly skuId: string;
        readonly batchId: string | null;
        quantity: number;
        readonly allocationIds: string[];
      }
    >();

    for (const alloc of activeAllocations) {
      if (alloc.stage === "allocated_storage") {
        const released = await releaseStockAllocationInTx(transaction as DatabaseTransaction, {
          warehouseId,
          slices: [
            {
              binId: alloc.locationId,
              skuId: alloc.skuId,
              batchId: alloc.batchId,
              qualityStatus: "good",
              quantity: alloc.quantity,
            },
          ],
        });
        if (!released.ok) return released;
        await allocRepo.updateAllocationInTx(transaction, warehouseId, alloc.id, {
          stage: "released",
        });
        continue;
      }

      const key = `${alloc.skuId}:${alloc.batchId ?? "null"}`;
      const existingGroup = cartGroups.get(key);
      if (existingGroup) {
        existingGroup.quantity += alloc.quantity;
        existingGroup.allocationIds.push(alloc.id);
      } else {
        cartGroups.set(key, {
          skuId: alloc.skuId,
          batchId: alloc.batchId,
          quantity: alloc.quantity,
          allocationIds: [alloc.id],
        });
      }
    }

    let activeCartSpawned = false;
    const spawnedPutbackTasks: Array<Record<string, unknown>> = [];
    for (const group of cartGroups.values()) {
      const suggestion = await suggestAndCommitPutawayInTx(transaction as DatabaseTransaction, {
        warehouseId,
        actorUserId: input.actorUserId,
        skuId: group.skuId,
        batchId: group.batchId,
        qualityStatus: "good",
        quantity: group.quantity,
        commitExpected: true,
        sourceReference: `outbound_reclaim:${outboundOrderId}:${group.skuId}`,
      });
      const needsTargetBin = !suggestion.ok;
      const targetBinId = suggestion.ok ? suggestion.value.targetBinId : null;
      const expectedCommitmentId = suggestion.ok ? suggestion.value.expectedCommitmentId : null;

      const [spawnedTask] = await tx
        .insert(warehouseTasks)
        .values({
          id: generateUuidV7(),
          warehouseId,
          taskType: "putback",
          status: activeCartSpawned ? "bound_pending" : "in_progress",
          needsTargetBin,
          sourceOrigin: "outbound_cancel_cart",
          outboundOrderId,
          isVip: order.isVip,
          sourceBinId: null,
          targetBinId,
          expectedCommitmentId,
          skuId: group.skuId,
          batchId: group.batchId,
          qualityStatus: "good",
          quantity: group.quantity,
          assignedToUserId: input.previousPickerUserId,
          claimedAt: now,
          pickedUpAt: now,
          createdByUserId: input.actorUserId,
        })
        .returning();
      if (spawnedTask) {
        spawnedPutbackTasks.push(spawnedTask);
      }
      activeCartSpawned = true;

      for (const allocationId of group.allocationIds) {
        await allocRepo.updateAllocationInTx(transaction, warehouseId, allocationId, {
          stage: "putback_pending",
        });
      }
    }

    if (input.mode === "post_pick_cancel") {
      const cancelledOrder = await orderRepo.updateOrderInTx(
        transaction,
        warehouseId,
        outboundOrderId,
        {
          status: "cancelled",
          cancelReasonCode: "customer_cancelled",
          cancelReasonExplanation: input.reasonExplanation,
          cancelledByUserId: input.actorUserId,
          cancelledAt: now,
          pickingStartedAt: null,
        },
      );
      return ok({ order: cancelledOrder, spawnedPutbackTasks });
    }

    // ADR-0005 cart_recovery: attempt 100% FEFO/FIFO reallocation back to 'allocated', fallback to 'new'.
    const orderLines = await tx
      .select()
      .from(outboundOrderLines)
      .where(
        and(
          eq(outboundOrderLines.warehouseId, warehouseId),
          eq(outboundOrderLines.outboundOrderId, outboundOrderId),
        ),
      );
    const reallocatedRows: Array<{
      id: string;
      warehouseId: string;
      outboundOrderId: string;
      outboundOrderLineId: string;
      skuId: string;
      batchId: string | null;
      stage: "allocated_storage";
      locationType: "bin";
      locationId: string;
      quantity: number;
    }> = [];

    let fullReallocationSucceeded = orderLines.length > 0;
    for (const line of orderLines) {
      const fefo = await allocateStockFefoFifoInTx(transaction as DatabaseTransaction, {
        warehouseId,
        skuId: line.skuId,
        quantity: line.requestedQuantity,
        mode: "all_or_nothing",
      });
      if (!fefo.ok) {
        fullReallocationSucceeded = false;
        break;
      }
      for (const slice of fefo.value.slices) {
        reallocatedRows.push({
          id: generateUuidV7(),
          warehouseId,
          outboundOrderId,
          outboundOrderLineId: line.id,
          skuId: line.skuId,
          batchId: slice.batchId,
          stage: "allocated_storage",
          locationType: "bin",
          locationId: slice.binId,
          quantity: slice.quantity,
        });
      }
    }

    let updatedOrder: unknown = null;
    if (fullReallocationSucceeded) {
      await allocRepo.insertAllocationsBatchInTx(transaction, reallocatedRows);
      await tx.insert(warehouseTasks).values({
        id: generateUuidV7(),
        warehouseId,
        taskType: "pick",
        status: "open",
        needsTargetBin: false,
        sourceOrigin: "outbound_order",
        outboundOrderId,
        isVip: order.isVip,
        sourceBinId: null,
        targetBinId: null,
        expectedCommitmentId: null,
        skuId: null,
        batchId: null,
        qualityStatus: "good",
        quantity: null,
        assignedToUserId: null,
        claimedAt: null,
        pickedUpAt: null,
        createdByUserId: input.actorUserId,
      });
      updatedOrder = await orderRepo.updateOrderInTx(transaction, warehouseId, outboundOrderId, {
        status: "allocated",
        pickingStartedAt: null,
      });
    } else {
      for (const slice of reallocatedRows) {
        const rolledBack = await releaseStockAllocationInTx(transaction as DatabaseTransaction, {
          warehouseId,
          slices: [
            {
              binId: slice.locationId,
              skuId: slice.skuId,
              batchId: slice.batchId,
              qualityStatus: "good",
              quantity: slice.quantity,
            },
          ],
        });
        if (!rolledBack.ok) return rolledBack;
      }
      updatedOrder = await orderRepo.updateOrderInTx(transaction, warehouseId, outboundOrderId, {
        status: "new",
        pickingStartedAt: null,
      });
    }

    return ok({ order: updatedOrder, spawnedPutbackTasks });
  },

  async onCartPutbackReassignedInTx(
    transaction,
    warehouseId,
    outboundOrderId,
    skuId,
    batchId,
    fromWorkerUserId,
    toWorkerUserId,
  ) {
    const tx = toDrizzleTransaction(transaction);
    const batchPred =
      batchId === null
        ? sql`${outboundOrderAllocations.batchId} IS NULL`
        : eq(outboundOrderAllocations.batchId, batchId);
    await tx
      .update(outboundOrderAllocations)
      .set({ locationId: toWorkerUserId, updatedAt: sql`NOW()` })
      .where(
        and(
          eq(outboundOrderAllocations.warehouseId, warehouseId),
          eq(outboundOrderAllocations.outboundOrderId, outboundOrderId),
          eq(outboundOrderAllocations.skuId, skuId),
          batchPred,
          eq(outboundOrderAllocations.locationType, "cart_user"),
          eq(outboundOrderAllocations.locationId, fromWorkerUserId),
          inArray(outboundOrderAllocations.stage, ["putback_pending"]),
        ),
      );
    return ok(undefined);
  },

  async onPutbackCompletedInTx(
    transaction,
    warehouseId,
    outboundOrderId,
    skuId,
    batchId,
    originLocationType,
    originLocationId,
  ) {
    const tx = toDrizzleTransaction(transaction);
    const batchPred =
      batchId === null
        ? sql`${outboundOrderAllocations.batchId} IS NULL`
        : eq(outboundOrderAllocations.batchId, batchId);
    await tx
      .update(outboundOrderAllocations)
      .set({ stage: "released", updatedAt: sql`NOW()` })
      .where(
        and(
          eq(outboundOrderAllocations.warehouseId, warehouseId),
          eq(outboundOrderAllocations.outboundOrderId, outboundOrderId),
          eq(outboundOrderAllocations.skuId, skuId),
          batchPred,
          eq(outboundOrderAllocations.locationType, originLocationType),
          eq(outboundOrderAllocations.locationId, originLocationId),
          inArray(outboundOrderAllocations.stage, ["putback_pending"]),
        ),
      );
    return ok(undefined);
  },
};
