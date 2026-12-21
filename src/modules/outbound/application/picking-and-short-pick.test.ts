import { describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";
import type { OutboundOrderEntity } from "../infrastructure";
import { dropoffOrderToPackingUseCase, recordPickTransferUseCase } from "./picking";
import type { OutboundAppPorts } from "./ports";
import { confirmPickShortShipUseCase, reportShortPickUseCase } from "./short-pick";

function createPickingTestPorts(overrides?: {
  role?: string;
  orderStatus?: "in_picking" | "cancelled";
  binFrozen?: boolean;
  batchHeld?: boolean;
  cartQty?: number;
  storageQty?: number;
  alternateAvailable?: boolean;
}) {
  let idCounter = 0;
  const transferToCartSpy = vi.fn(async () => ok({ ledgerEntryId: "led-1" }));
  const transferToPackingSpy = vi.fn(async () => ok({ ledgerEntryId: "led-2" }));
  const freezeBinSpy = vi.fn(async () => undefined);
  const upsertRecountSpy = vi.fn(async () => "recount-1");
  const releaseAllocSpy = vi.fn(async () => ok({ releasedQuantity: 3 }));
  const completePickTaskSpy = vi.fn(async () => 1);
  const updateOrderSpy = vi.fn(
    async (
      _tx: unknown,
      _whId: string,
      orderId: string,
      patch: Partial<OutboundOrderEntity>,
    ): Promise<OutboundOrderEntity | null> => ({
      id: orderId,
      warehouseId: "wh-1",
      orderNumber: "ORD-1",
      partnerId: "p-1",
      status: patch.status ?? overrides?.orderStatus ?? "in_picking",
      isVip: false,
      isShortShipped: Boolean(patch.isShortShipped),
      notes: null,
      holdKind: patch.holdKind ?? null,
      holdReasonCode: patch.holdReasonCode ?? null,
      holdReasonExplanation: null,
      holdSetByUserId: null,
      holdSetAt: null,
      holdResolutionAction: null,
      holdResolutionReasonCode: null,
      holdResolutionExplanation: null,
      holdResolvedByUserId: null,
      holdResolvedAt: null,
      shortShipReasonCode: patch.shortShipReasonCode ?? null,
      shortShipReasonExplanation: null,
      cancelReasonCode: patch.cancelReasonCode ?? null,
      cancelReasonExplanation: null,
      createdByUserId: "u-1",
      allocatedByUserId: null,
      allocatedAt: null,
      pickingStartedAt: null,
      pickedAt: null,
      checkedByUserId: null,
      checkedAt: null,
      packedByUserId: null,
      packedAt: null,
      shippedByUserId: null,
      shippedAt: null,
      cancelledByUserId: null,
      cancelledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  );

  const storageQty = overrides?.storageQty ?? 5;
  const cartQty = overrides?.cartQty ?? 0;

  const ports: OutboundAppPorts = {
    generateId: () => `11111111-1111-7111-8111-${String(++idCounter).padStart(12, "0")}`,
    now: () => new Date("2026-12-21T10:00:00Z"),
    runInTransaction: async (work) => work("mock-tx"),
    requireWarehouseMember: async () =>
      ok({
        warehouseId: "wh-1",
        activeRole: overrides?.role ?? "picker",
        isSandbox: false,
        timezone: "Europe/Kyiv",
      }),
    lockWarehouseForUpdate: async () => ({
      id: "wh-1",
      timezone: "Europe/Kyiv",
      isSandbox: false,
    }),
    consumeWriteRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
    catalog: {
      findPartnerByIdInTx: async () => null,
      findSkuByIdInTx: async () => null,
      findPackagingByIdInTx: async () => null,
      findBatchByIdInTx: async (_tx, _whId, batchId) => ({
        id: batchId,
        skuId: "sku-1",
        batchNumber: "LOT-1",
        expiryDate: "2027-01-01",
        isHeld: Boolean(overrides?.batchHeld),
      }),
    },
    topology: {
      findBinByIdInTxForUpdate: async (_tx, _whId, binId) => ({
        id: binId,
        zoneType: binId.includes("pack") ? "packing" : "storage",
        canonicalAddress: binId.toUpperCase(),
        isActive: true,
        isFrozen: binId.includes("pack") ? false : Boolean(overrides?.binFrozen),
      }),
      listActiveBinsByZoneTypeInTx: async () => [],
      applyAutomaticShortPickFreezeInTx: freezeBinSpy,
    },
    inventory: {
      allocateStockFefoFifoInTx: async () =>
        ok({
          slices:
            overrides?.alternateAvailable === true
              ? [{ binId: "bin-alt-2", skuId: "sku-1", batchId: null, allocatedQuantity: 3 }]
              : [],
        }),
      releaseStockAllocationInTx: releaseAllocSpy,
      suggestAndCommitPutawayInTx: async () =>
        ok({
          targetBinId: "bin-1",
          targetBinAddress: "A",
          expectedCommitmentId: "c-1",
          needsTargetBin: false,
        }),
      transferAllocatedToCartInTx: transferToCartSpy,
      transferCartToStagingBinInTx: transferToPackingSpy,
      transferStagingBinToStagingBinInTx: async () => ok({ ledgerEntryId: "l-3" }),
      dispatchFromExpeditionBinInTx: async () => ok({ ledgerEntryId: "l-4" }),
      writeOffAllocatedShortageInTx: async () => ok({ ledgerEntryId: "l-5" }),
      moveAllocatedToQuarantineInTx: async () => ok({ ledgerEntryId: "l-6" }),
    },
    orders: {
      insertOrderWithLinesInTx: async () => {
        throw new Error("unused");
      },
      findByIdInTxForUpdate: async () => ({
        id: "ord-1",
        warehouseId: "wh-1",
        orderNumber: "ORD-1",
        partnerId: "p-1",
        status: overrides?.orderStatus ?? "in_picking",
        isVip: false,
        isShortShipped: false,
        notes: null,
        holdKind: null,
        holdReasonCode: null,
        holdReasonExplanation: null,
        holdSetByUserId: null,
        holdSetAt: null,
        holdResolutionAction: null,
        holdResolutionReasonCode: null,
        holdResolutionExplanation: null,
        holdResolvedByUserId: null,
        holdResolvedAt: null,
        shortShipReasonCode: null,
        shortShipReasonExplanation: null,
        cancelReasonCode: null,
        cancelReasonExplanation: null,
        createdByUserId: "u-1",
        allocatedByUserId: null,
        allocatedAt: null,
        pickingStartedAt: null,
        pickedAt: null,
        checkedByUserId: null,
        checkedAt: null,
        packedByUserId: null,
        packedAt: null,
        shippedByUserId: null,
        shippedAt: null,
        cancelledByUserId: null,
        cancelledAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      listLinesByOrderInTxForUpdate: async () => [],
      replaceOrderLinesInTx: async () => {
        throw new Error("unused");
      },
      deleteNewOrderInTx: async () => false,
      updateOrderInTx: updateOrderSpy,
      transitionPackedToShippedSingleWinnerInTx: async () => null,
    },
    allocations: {
      insertAllocationsBatchInTx: async (_tx, inputs) =>
        inputs.map((i) => ({ ...i, createdAt: new Date(), updatedAt: new Date() })),
      listByOrderInTxForUpdate: async () => [
        ...(storageQty > 0
          ? [
              {
                id: "alloc-1",
                warehouseId: "wh-1",
                outboundOrderId: "ord-1",
                outboundOrderLineId: "line-1",
                skuId: "sku-1",
                batchId: overrides?.batchHeld ? "batch-1" : null,
                stage: "allocated_storage" as const,
                locationType: "bin" as const,
                locationId: "bin-stg-1",
                quantity: storageQty,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            ]
          : []),
        ...(cartQty > 0
          ? [
              {
                id: "alloc-cart",
                warehouseId: "wh-1",
                outboundOrderId: "ord-1",
                outboundOrderLineId: "line-1",
                skuId: "sku-1",
                batchId: null,
                stage: "in_cart" as const,
                locationType: "cart_user" as const,
                locationId: "picker-1",
                quantity: cartQty,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            ]
          : []),
      ],
      updateAllocationInTx: async () => null,
    },
    parcels: {
      insertParcelsBatchInTx: async () => ({ parcels: [], items: [] }),
      listParcelsByOrderInTxForUpdate: async () => [],
      updateParcelsStatusByOrderInTx: async () => 0,
    },
    discrepancies: {
      insertDiscrepancyInTx: async () => {
        throw new Error("unused");
      },
      listOpenByOrderInTxForUpdate: async () => [],
      resolveOpenByOrderInTx: async () => 0,
    },
    tasks: {
      insertOutboundTaskInTx: async () => ({}),
      upsertBlindRecountTaskInTx: upsertRecountSpy,
      updateVipByOutboundOrderInTx: async () => 0,
      cancelOpenPickTasksByOutboundOrderInTx: async () => 0,
      completePickTasksByOutboundOrderInTx: completePickTaskSpy,
      findByOutboundOrderIdInTxForUpdate: async () => [
        {
          id: "task-pick-1",
          taskType: "pick",
          status: "in_progress",
          assignedToUserId: "picker-1",
        },
      ],
    },
    queries: {
      listOutboundOrders: async () => ({ items: [], hasNext: false, nextCursor: null }),
      getOutboundOrderDetail: async () => null,
    },
  };

  return {
    ports,
    transferToCartSpy,
    transferToPackingSpy,
    freezeBinSpy,
    upsertRecountSpy,
    releaseAllocSpy,
    updateOrderSpy,
    completePickTaskSpy,
  };
}

describe("T7: outbound picking and Short-Pick recovery use cases", () => {
  it("transfers picked stop to cart_user_<id> and drops off to Packing bin (AC-04)", async () => {
    const pick = createPickingTestPorts({ storageQty: 5, cartQty: 0 });
    const res = await recordPickTransferUseCase(pick.ports, "picker-1", "wh-1", "ord-1", {
      allocationId: "alloc-1",
      scannedBinId: "bin-stg-1",
      scannedSkuId: "sku-1",
      scannedBatchId: null,
      quantity: 5,
    });
    expect(res.ok).toBe(true);
    expect(pick.transferToCartSpy).toHaveBeenCalledTimes(1);

    const dropoff = createPickingTestPorts({ storageQty: 0, cartQty: 5 });
    const dropRes = await dropoffOrderToPackingUseCase(dropoff.ports, "picker-1", "wh-1", "ord-1", {
      packingBinId: "bin-pack-1",
    });
    expect(dropRes.ok).toBe(true);
    expect(dropoff.transferToPackingSpy).toHaveBeenCalledTimes(1);
    expect(dropoff.completePickTaskSpy).toHaveBeenCalledTimes(1);
  });

  it("blocks cancelled order mid-pick and handles Short-Pick freeze, recount, alternate reallocation, and 0-qty cancel (AC-05, AC-06)", async () => {
    const cancelled = createPickingTestPorts({ orderStatus: "cancelled" });
    const cancelRes = await recordPickTransferUseCase(
      cancelled.ports,
      "picker-1",
      "wh-1",
      "ord-1",
      {
        allocationId: "alloc-1",
        scannedBinId: "bin-stg-1",
        scannedSkuId: "sku-1",
        scannedBatchId: null,
        quantity: 2,
      },
    );
    expect(cancelRes.ok).toBe(false);
    if (!cancelRes.ok) expect(cancelRes.error.code).toBe("CONFLICT");

    const shortPick = createPickingTestPorts({ storageQty: 5, alternateAvailable: true });
    const spRes = await reportShortPickUseCase(shortPick.ports, "picker-1", "wh-1", "ord-1", {
      allocationId: "alloc-1",
      foundQuantity: 2,
    });
    expect(spRes.ok).toBe(true);
    expect(shortPick.upsertRecountSpy).toHaveBeenCalledTimes(1);
    expect(shortPick.freezeBinSpy).toHaveBeenCalledTimes(1);
    expect(shortPick.transferToCartSpy).toHaveBeenCalledTimes(1);
    expect(shortPick.releaseAllocSpy).toHaveBeenCalledTimes(1);

    const zeroCancel = createPickingTestPorts({ storageQty: 0, cartQty: 0 });
    const zcRes = await confirmPickShortShipUseCase(zeroCancel.ports, "picker-1", "wh-1", "ord-1", {
      reasonCode: "stock_not_found",
    });
    expect(zcRes.ok).toBe(true);
    expect(zeroCancel.updateOrderSpy).toHaveBeenCalledWith(
      "mock-tx",
      "wh-1",
      "ord-1",
      expect.objectContaining({
        status: "cancelled",
        cancelReasonCode: "out_of_stock_unresolvable",
      }),
    );
  });
});
