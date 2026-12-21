import { and, eq } from "drizzle-orm";
import { consumeRateLimit } from "@/modules/auth";
import {
  allocateStockFefoFifoInTx,
  dispatchFromExpeditionBinInTx,
  moveAllocatedToQuarantineInTx,
  releaseStockAllocationInTx,
  suggestAndCommitPutawayInTx,
  transferAllocatedToCartInTx,
  transferCartToStagingBinInTx,
  transferStagingBinToStagingBinInTx,
  writeOffAllocatedShortageInTx,
} from "@/modules/inventory";
import { applyAutomaticShortPickFreeze } from "@/modules/topology";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { batches, bins, partners, skuPackaging, skus, warehouses, zones } from "@/shared/db/schema";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import { createAppError, err, ok } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  allocateOutboundOrderUseCase,
  cancelOutboundOrderUseCase,
  confirmOrderShipmentUseCase,
  confirmPickShortShipUseCase,
  createOutboundOrderUseCase,
  deleteNewOutboundOrderUseCase,
  dropoffOrderToPackingUseCase,
  getOrderParcelLabelMetadataUseCase,
  getOutboundOrderUseCase,
  listOutboundOrdersUseCase,
  type OutboundAppPorts,
  packAndStageOrderUseCase,
  recordPickTransferUseCase,
  reportCheckerDiscrepancyUseCase,
  reportShortPickUseCase,
  resolveOutboundSupervisorHoldUseCase,
  setOutboundOrderVipUseCase,
  updateNewOutboundOrderUseCase,
  verifyPickedOrderUseCase,
} from "./application";
import type { OutboundOrderStatus } from "./domain";
import {
  OutboundAllocationRepository,
  OutboundDiscrepancyRepository,
  OutboundOrderRepository,
  OutboundParcelRepository,
  OutboundQueryRepository,
  toDrizzleTransaction,
} from "./infrastructure";

export function buildDefaultOutboundPorts(): OutboundAppPorts {
  const orderRepo = new OutboundOrderRepository();
  const allocationRepo = new OutboundAllocationRepository();
  const parcelRepo = new OutboundParcelRepository();
  const discrepancyRepo = new OutboundDiscrepancyRepository();
  const queryRepo = new OutboundQueryRepository();

  return {
    generateId: () => generateUuidV7(),
    now: () => new Date(),
    runInTransaction: (work) => withResultTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const context = await requireWarehouseContext(userId, warehouseId);
      if (!context.ok) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      return ok({
        warehouseId: context.value.warehouse.id,
        activeRole: context.value.activeRole,
        isSandbox: context.value.warehouse.isSandbox,
        timezone: context.value.warehouse.timezone,
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) => {
      const locked = await lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId);
      if (!locked) return null;
      const rows = await toDrizzleTransaction(transaction)
        .select({ timezone: warehouses.timezone })
        .from(warehouses)
        .where(eq(warehouses.id, warehouseId))
        .limit(1);
      return {
        id: locked.id,
        isSandbox: locked.isSandbox,
        timezone: rows[0]?.timezone ?? "Europe/Kyiv",
      };
    },
    consumeWriteRateLimit: async (warehouseId, userId) => {
      const res = await consumeRateLimit({
        scope: "outbound_write",
        rawKey: `${warehouseId}:${userId}`,
      });
      return { allowed: res.allowed, retryAfterSeconds: res.retryAfterSeconds };
    },
    catalog: {
      findPartnerByIdInTx: async (transaction, warehouseId, partnerId) => {
        if (!isValidUuid(partnerId)) return null;
        const tx = toDrizzleTransaction(transaction);
        const rows = await tx
          .select({
            id: partners.id,
            name: partners.name,
            partnerKind: partners.roleType,
            isActive: partners.isActive,
          })
          .from(partners)
          .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, partnerId)))
          .limit(1);
        const row = rows[0];
        return row
          ? {
              ...row,
              partnerKind: row.partnerKind as "supplier" | "customer" | "both",
            }
          : null;
      },
      findSkuByIdInTx: async (transaction, warehouseId, skuId) => {
        if (!isValidUuid(skuId)) return null;
        const tx = toDrizzleTransaction(transaction);
        const rows = await tx
          .select({
            id: skus.id,
            skuCode: skus.skuCode,
            name: skus.name,
            baseUom: skus.baseUom,
            trackBatches: skus.trackBatches,
            requiresExpiry: skus.requiresExpiry,
            isActive: skus.isActive,
          })
          .from(skus)
          .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
          .limit(1);
        return rows[0] ?? null;
      },
      findPackagingByIdInTx: async (transaction, warehouseId, packagingId) => {
        if (!isValidUuid(packagingId)) return null;
        const tx = toDrizzleTransaction(transaction);
        const rows = await tx
          .select({
            id: skuPackaging.id,
            skuId: skuPackaging.skuId,
            baseUomMultiplier: skuPackaging.baseUomMultiplier,
            isActive: skuPackaging.isActive,
          })
          .from(skuPackaging)
          .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
          .limit(1);
        return rows[0] ?? null;
      },
      findBatchByIdInTx: async (transaction, warehouseId, batchId) => {
        if (!isValidUuid(batchId)) return null;
        const tx = toDrizzleTransaction(transaction);
        const rows = await tx
          .select({
            id: batches.id,
            skuId: batches.skuId,
            batchNumber: batches.batchNumber,
            expiryDate: batches.expiryDate,
            isHeld: batches.isHeld,
          })
          .from(batches)
          .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, batchId)))
          .limit(1);
        return rows[0] ?? null;
      },
    },
    topology: {
      findBinByIdInTxForUpdate: async (transaction, warehouseId, binId) => {
        if (!isValidUuid(binId)) return null;
        const tx = toDrizzleTransaction(transaction);
        const rows = await tx
          .select({
            id: bins.id,
            zoneType: zones.zoneType,
            canonicalAddress: bins.canonicalAddress,
            isActive: bins.isActive,
            isFrozen: bins.isFrozen,
          })
          .from(bins)
          .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
          .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
          .limit(1)
          .for("update");
        return rows[0] ?? null;
      },
      listActiveBinsByZoneTypeInTx: async (transaction, warehouseId, zoneType) => {
        const tx = toDrizzleTransaction(transaction);
        return tx
          .select({
            id: bins.id,
            canonicalAddress: bins.canonicalAddress,
            isActive: bins.isActive,
            isFrozen: bins.isFrozen,
          })
          .from(bins)
          .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
          .where(
            and(
              eq(bins.warehouseId, warehouseId),
              eq(zones.zoneType, zoneType),
              eq(bins.isActive, true),
              eq(bins.isFrozen, false),
            ),
          );
      },
      applyAutomaticShortPickFreezeInTx: async (transaction, warehouseId, binId, actorUserId) => {
        await applyAutomaticShortPickFreeze(transaction as DatabaseTransaction, {
          warehouseId,
          binId,
          actorUserId,
        });
      },
    },
    inventory: {
      allocateStockFefoFifoInTx: async (transaction, input) => {
        const res = await allocateStockFefoFifoInTx(transaction as DatabaseTransaction, {
          warehouseId: input.warehouseId,
          skuId: input.skuId,
          quantity: input.requestedQuantity,
          mode: input.mode,
        });
        if (!res.ok) return res;
        return ok({
          slices: res.value.slices.map((s) => ({
            binId: s.binId,
            skuId: s.skuId,
            batchId: s.batchId,
            allocatedQuantity: s.quantity,
          })),
        });
      },
      releaseStockAllocationInTx: async (transaction, input) => {
        const res = await releaseStockAllocationInTx(transaction as DatabaseTransaction, {
          warehouseId: input.warehouseId,
          slices: [
            {
              binId: input.binId,
              skuId: input.skuId,
              batchId: input.batchId,
              qualityStatus: "good",
              quantity: input.quantity,
            },
          ],
        });
        if (!res.ok) return res;
        return ok({ releasedQuantity: res.value.releasedCount });
      },
      suggestAndCommitPutawayInTx: async (transaction, input) => {
        const res = await suggestAndCommitPutawayInTx(transaction as DatabaseTransaction, {
          ...input,
          commitExpected: true,
        });
        if (!res.ok) {
          return ok({
            targetBinId: null,
            targetBinAddress: null,
            expectedCommitmentId: null,
            needsTargetBin: true,
          });
        }
        return ok({
          targetBinId: res.value.targetBinId,
          targetBinAddress: null,
          expectedCommitmentId: res.value.expectedCommitmentId,
          needsTargetBin: false,
        });
      },
      transferAllocatedToCartInTx: (transaction, input) =>
        transferAllocatedToCartInTx(transaction as DatabaseTransaction, input),
      transferCartToStagingBinInTx: (transaction, input) =>
        transferCartToStagingBinInTx(transaction as DatabaseTransaction, input),
      transferStagingBinToStagingBinInTx: (transaction, input) =>
        transferStagingBinToStagingBinInTx(transaction as DatabaseTransaction, input),
      dispatchFromExpeditionBinInTx: (transaction, input) =>
        dispatchFromExpeditionBinInTx(transaction as DatabaseTransaction, input),
      writeOffAllocatedShortageInTx: (transaction, input) =>
        writeOffAllocatedShortageInTx(transaction as DatabaseTransaction, input),
      moveAllocatedToQuarantineInTx: (transaction, input) =>
        moveAllocatedToQuarantineInTx(transaction as DatabaseTransaction, input),
    },
    orders: {
      insertOrderWithLinesInTx: (tx, input) => orderRepo.insertOrderWithLinesInTx(tx, input),
      findByIdInTxForUpdate: (tx, warehouseId, orderId) =>
        orderRepo.findByIdInTxForUpdate(tx, warehouseId, orderId),
      listLinesByOrderInTxForUpdate: (tx, warehouseId, orderId) =>
        orderRepo.listLinesByOrderInTxForUpdate(tx, warehouseId, orderId),
      replaceOrderLinesInTx: (tx, warehouseId, orderId, patch, lines) =>
        orderRepo.replaceOrderLinesInTx(tx, warehouseId, orderId, patch, lines),
      deleteNewOrderInTx: (tx, warehouseId, orderId) =>
        orderRepo.deleteNewOrderInTx(tx, warehouseId, orderId),
      updateOrderInTx: (tx, warehouseId, orderId, patch) =>
        orderRepo.updateOrderInTx(tx, warehouseId, orderId, patch),
      transitionPackedToShippedSingleWinnerInTx: (
        tx,
        warehouseId,
        orderId,
        actorUserId,
        shippedAt,
      ) =>
        orderRepo.transitionPackedToShippedSingleWinnerInTx(
          tx,
          warehouseId,
          orderId,
          actorUserId,
          shippedAt,
        ),
    },
    allocations: {
      insertAllocationsBatchInTx: (tx, inputs) =>
        allocationRepo.insertAllocationsBatchInTx(tx, inputs),
      listByOrderInTxForUpdate: (tx, warehouseId, orderId, stages) =>
        allocationRepo.listByOrderInTxForUpdate(tx, warehouseId, orderId, stages),
      updateAllocationInTx: (tx, warehouseId, allocationId, patch) =>
        allocationRepo.updateAllocationInTx(tx, warehouseId, allocationId, patch),
    },
    parcels: {
      insertParcelsBatchInTx: (tx, parcels, items) =>
        parcelRepo.insertParcelsBatchInTx(tx, parcels, items),
      listParcelsByOrderInTxForUpdate: (tx, warehouseId, orderId) =>
        parcelRepo.listParcelsByOrderInTxForUpdate(tx, warehouseId, orderId),
      updateParcelsStatusByOrderInTx: (tx, warehouseId, orderId, status) =>
        parcelRepo.updateParcelsStatusByOrderInTx(tx, warehouseId, orderId, status),
    },
    discrepancies: {
      insertDiscrepancyInTx: (tx, input) => discrepancyRepo.insertDiscrepancyInTx(tx, input),
      listOpenByOrderInTxForUpdate: (tx, warehouseId, orderId) =>
        discrepancyRepo.listOpenByOrderInTxForUpdate(tx, warehouseId, orderId),
      resolveOpenByOrderInTx: (tx, warehouseId, orderId, patch) =>
        discrepancyRepo.resolveOpenByOrderInTx(tx, warehouseId, orderId, patch),
    },
    tasks: {
      insertOutboundTaskInTx: async (tx, input) => {
        const { warehouseTasks } = await import("@/shared/db/schema");
        return toDrizzleTransaction(tx).insert(warehouseTasks).values({
          id: input.id,
          warehouseId: input.warehouseId,
          taskType: input.taskType,
          status: input.status,
          needsTargetBin: input.needsTargetBin,
          sourceOrigin: input.sourceOrigin,
          outboundOrderId: input.outboundOrderId,
          isVip: input.isVip,
          sourceBinId: input.sourceBinId,
          targetBinId: input.targetBinId,
          expectedCommitmentId: input.expectedCommitmentId,
          skuId: input.skuId,
          batchId: input.batchId,
          qualityStatus: "good",
          quantity: input.quantity,
          assignedToUserId: input.assignedToUserId,
          claimedAt: input.claimedAt,
          pickedUpAt: input.pickedUpAt,
          createdByUserId: input.createdByUserId,
        });
      },
      upsertBlindRecountTaskInTx: async (tx, input) => {
        const { warehouseTasks } = await import("@/shared/db/schema");
        const inserted = await toDrizzleTransaction(tx)
          .insert(warehouseTasks)
          .values({
            id: input.id,
            warehouseId: input.warehouseId,
            taskType: "blind_recount",
            status: "open",
            needsTargetBin: false,
            sourceOrigin: "short_pick_freeze",
            outboundOrderId: input.outboundOrderId,
            isVip: false,
            sourceBinId: input.sourceBinId,
            qualityStatus: "good",
            createdByUserId: input.createdByUserId,
          })
          .onConflictDoNothing()
          .returning({ id: warehouseTasks.id });
        return inserted[0]?.id ?? input.id;
      },
      updateVipByOutboundOrderInTx: async (tx, warehouseId, outboundOrderId, isVip) => {
        const { warehouseTasks } = await import("@/shared/db/schema");
        const rows = await toDrizzleTransaction(tx)
          .update(warehouseTasks)
          .set({ isVip })
          .where(
            and(
              eq(warehouseTasks.warehouseId, warehouseId),
              eq(warehouseTasks.outboundOrderId, outboundOrderId),
            ),
          )
          .returning({ id: warehouseTasks.id });
        return rows.length;
      },
      cancelOpenPickTasksByOutboundOrderInTx: async (tx, warehouseId, outboundOrderId) => {
        const { warehouseTasks } = await import("@/shared/db/schema");
        const rows = await toDrizzleTransaction(tx)
          .update(warehouseTasks)
          .set({ status: "cancelled" })
          .where(
            and(
              eq(warehouseTasks.warehouseId, warehouseId),
              eq(warehouseTasks.outboundOrderId, outboundOrderId),
              eq(warehouseTasks.taskType, "pick"),
            ),
          )
          .returning({ id: warehouseTasks.id });
        return rows.length;
      },
      completePickTasksByOutboundOrderInTx: async (
        tx,
        warehouseId,
        outboundOrderId,
        completedAt,
      ) => {
        const { warehouseTasks } = await import("@/shared/db/schema");
        const rows = await toDrizzleTransaction(tx)
          .update(warehouseTasks)
          .set({ status: "completed", completedAt })
          .where(
            and(
              eq(warehouseTasks.warehouseId, warehouseId),
              eq(warehouseTasks.outboundOrderId, outboundOrderId),
              eq(warehouseTasks.taskType, "pick"),
              eq(warehouseTasks.status, "in_progress"),
            ),
          )
          .returning({ id: warehouseTasks.id });
        return rows.length;
      },
      findByOutboundOrderIdInTxForUpdate: async (tx, warehouseId, outboundOrderId) => {
        const { warehouseTasks } = await import("@/shared/db/schema");
        return toDrizzleTransaction(tx)
          .select({
            id: warehouseTasks.id,
            taskType: warehouseTasks.taskType,
            status: warehouseTasks.status,
            assignedToUserId: warehouseTasks.assignedToUserId,
          })
          .from(warehouseTasks)
          .where(
            and(
              eq(warehouseTasks.warehouseId, warehouseId),
              eq(warehouseTasks.outboundOrderId, outboundOrderId),
            ),
          )
          .for("update");
      },
    },
    queries: {
      listOutboundOrders: (warehouseId, filters) =>
        queryRepo.listOutboundOrders(warehouseId, filters),
      getOutboundOrderDetail: (warehouseId, orderId) =>
        queryRepo.getOutboundOrderDetail(warehouseId, orderId),
    },
  };
}

export async function listOutboundOrders(
  userId: string,
  warehouseId: string,
  filters: {
    readonly status?: OutboundOrderStatus;
    readonly partnerId?: string;
    readonly skuId?: string;
    readonly isVip?: boolean;
    readonly isShortShipped?: boolean;
    readonly hasHold?: boolean;
    readonly search?: string;
    readonly cursor?: string;
    readonly limit?: number;
  } = {},
) {
  return listOutboundOrdersUseCase(buildDefaultOutboundPorts(), userId, warehouseId, filters);
}

export async function getOutboundOrderDetail(userId: string, warehouseId: string, orderId: string) {
  if (!isValidUuid(orderId)) {
    return err(createAppError("NOT_FOUND", "Outbound order not found."));
  }
  return getOutboundOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId);
}

export async function createOutboundOrder(
  userId: string,
  warehouseId: string,
  input: Parameters<typeof createOutboundOrderUseCase>[3],
) {
  return createOutboundOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, input);
}

export async function updateNewOutboundOrder(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof updateNewOutboundOrderUseCase>[4],
) {
  return updateNewOutboundOrderUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function deleteNewOutboundOrder(userId: string, warehouseId: string, orderId: string) {
  return deleteNewOutboundOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId);
}

export async function allocateOutboundOrder(userId: string, warehouseId: string, orderId: string) {
  return allocateOutboundOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId);
}

export async function setOutboundOrderVip(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  return setOutboundOrderVipUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function cancelOutboundOrder(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof cancelOutboundOrderUseCase>[4],
) {
  return cancelOutboundOrderUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function recordPickTransfer(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof recordPickTransferUseCase>[4],
) {
  return recordPickTransferUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function reportShortPick(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof reportShortPickUseCase>[4],
) {
  return reportShortPickUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId, input);
}

export async function confirmPickShortShip(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof confirmPickShortShipUseCase>[4],
) {
  return confirmPickShortShipUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function dropoffOrderToPacking(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof dropoffOrderToPackingUseCase>[4],
) {
  return dropoffOrderToPackingUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function verifyPickedOrder(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof verifyPickedOrderUseCase>[4],
) {
  return verifyPickedOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId, input);
}

export async function reportCheckerDiscrepancy(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof reportCheckerDiscrepancyUseCase>[4],
) {
  return reportCheckerDiscrepancyUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function resolveOutboundSupervisorHold(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof resolveOutboundSupervisorHoldUseCase>[4],
) {
  return resolveOutboundSupervisorHoldUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function packAndStageOrder(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof packAndStageOrderUseCase>[4],
) {
  return packAndStageOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId, input);
}

export async function getOrderParcelLabelMetadata(
  userId: string,
  warehouseId: string,
  orderId: string,
) {
  return getOrderParcelLabelMetadataUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
  );
}

export async function confirmOrderShipment(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof confirmOrderShipmentUseCase>[4],
) {
  return confirmOrderShipmentUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}
