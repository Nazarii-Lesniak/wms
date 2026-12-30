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
import {
  cancelOpenPickTasksByOutboundOrderInTx,
  completePickTasksByOutboundOrderInTx,
  findTasksByOutboundOrderInTxForUpdate,
  insertOutboundTaskInTx,
  updateVipByOutboundOrderInTx,
  upsertBlindRecountTaskInTx,
} from "@/modules/tasks";
import { applyAutomaticShortPickFreeze } from "@/modules/topology";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { batches, bins, partners, skuPackaging, skus, zones } from "@/shared/db/schema";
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
import type { OutboundHoldKind, OutboundOrderStatus } from "./domain";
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
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) => {
      const locked = await lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId);
      if (!locked) return null;
      return {
        id: locked.id,
        isSandbox: locked.isSandbox,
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
        return applyAutomaticShortPickFreeze(transaction as DatabaseTransaction, {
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
      insertOutboundTaskInTx: async (tx, input) => insertOutboundTaskInTx(tx, input),
      upsertBlindRecountTaskInTx: async (tx, input) => upsertBlindRecountTaskInTx(tx, input),
      updateVipByOutboundOrderInTx: async (tx, warehouseId, outboundOrderId, isVip) =>
        updateVipByOutboundOrderInTx(tx, warehouseId, outboundOrderId, isVip),
      cancelOpenPickTasksByOutboundOrderInTx: async (tx, warehouseId, outboundOrderId) =>
        cancelOpenPickTasksByOutboundOrderInTx(tx, warehouseId, outboundOrderId),
      completePickTasksByOutboundOrderInTx: async (tx, warehouseId, outboundOrderId, completedAt) =>
        completePickTasksByOutboundOrderInTx(tx, warehouseId, outboundOrderId, completedAt),
      findByOutboundOrderIdInTxForUpdate: async (tx, warehouseId, outboundOrderId, taskTypes) => {
        const rows = await findTasksByOutboundOrderInTxForUpdate(
          tx,
          warehouseId,
          outboundOrderId,
          taskTypes as readonly ("putaway" | "pick" | "putback" | "blind_recount")[] | undefined,
        );
        return rows.map((row) => ({
          id: row.id,
          taskType: row.taskType,
          status: row.status,
          assignedToUserId: row.assignedToUserId,
        }));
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

export type OutboundBalanceViewLogger = (input: {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: string;
}) => Promise<void>;

import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProvider,
  setCrossModuleProvider,
} from "@/shared/runtime";

export function setBalanceViewLogger(logger: OutboundBalanceViewLogger | null): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.OUTBOUND_BALANCE_VIEW_LOGGER, logger);
}

function getOutboundBalanceViewLogger(): OutboundBalanceViewLogger | null {
  return (
    getCrossModuleProvider<OutboundBalanceViewLogger | null>(
      CROSS_MODULE_PROVIDER_KEYS.OUTBOUND_BALANCE_VIEW_LOGGER,
    ) ?? null
  );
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
    readonly holdKind?: OutboundHoldKind;
    readonly assigneeUserId?: string;
    readonly search?: string;
    readonly cursor?: string;
    readonly before?: string;
    readonly limit?: number;
  } = {},
) {
  if (!isValidUuid(warehouseId)) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const ports = buildDefaultOutboundPorts();
  const result = await listOutboundOrdersUseCase(ports, userId, warehouseId, filters);
  if (result.ok) {
    const ctx = await requireWarehouseContext(userId, warehouseId);
    if (ctx.ok && ctx.value.activeRole !== "inventory_auditor") {
      await getOutboundBalanceViewLogger()?.({
        warehouseId,
        userId,
        activeRole: ctx.value.activeRole,
      });
    }
  }
  return result;
}

function invalidOrderIdError() {
  return err(createAppError("NOT_FOUND", "Outbound order not found."));
}

export async function getOutboundOrderDetail(userId: string, warehouseId: string, orderId: string) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  const ports = buildDefaultOutboundPorts();
  const result = await getOutboundOrderUseCase(ports, userId, warehouseId, orderId);
  if (result.ok) {
    const ctx = await requireWarehouseContext(userId, warehouseId);
    if (ctx.ok && ctx.value.activeRole !== "inventory_auditor") {
      await getOutboundBalanceViewLogger()?.({
        warehouseId,
        userId,
        activeRole: ctx.value.activeRole,
      });
    }
  }
  return result;
}

export async function createOutboundOrder(
  userId: string,
  warehouseId: string,
  input: Parameters<typeof createOutboundOrderUseCase>[3],
) {
  if (!isValidUuid(warehouseId)) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return createOutboundOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, input);
}

export async function updateNewOutboundOrder(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof updateNewOutboundOrderUseCase>[4],
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  return updateNewOutboundOrderUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}

export async function deleteNewOutboundOrder(userId: string, warehouseId: string, orderId: string) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  return deleteNewOutboundOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId);
}

export async function allocateOutboundOrder(userId: string, warehouseId: string, orderId: string) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  return allocateOutboundOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId);
}

export async function setOutboundOrderVip(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  return reportShortPickUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId, input);
}

export async function confirmPickShortShip(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof confirmPickShortShipUseCase>[4],
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  return verifyPickedOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId, input);
}

export async function reportCheckerDiscrepancy(
  userId: string,
  warehouseId: string,
  orderId: string,
  input: Parameters<typeof reportCheckerDiscrepancyUseCase>[4],
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  return packAndStageOrderUseCase(buildDefaultOutboundPorts(), userId, warehouseId, orderId, input);
}

export async function getOrderParcelLabelMetadata(
  userId: string,
  warehouseId: string,
  orderId: string,
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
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
  if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) return invalidOrderIdError();
  return confirmOrderShipmentUseCase(
    buildDefaultOutboundPorts(),
    userId,
    warehouseId,
    orderId,
    input,
  );
}
