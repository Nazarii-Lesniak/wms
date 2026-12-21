import { describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";
import {
  allocateOutboundOrderUseCase,
  cancelOutboundOrderUseCase,
  createOutboundOrderUseCase,
  setOutboundOrderVipUseCase,
} from "./order-lifecycle";
import { getOutboundOrderUseCase, listOutboundOrdersUseCase } from "./order-queries";
import type { OutboundAppPorts } from "./ports";

function buildMockPorts(role = "wms_operator"): {
  ports: OutboundAppPorts;
  releaseAllocationSpy: ReturnType<typeof vi.fn>;
  insertTaskSpy: ReturnType<typeof vi.fn>;
} {
  let idCounter = 0;
  const releaseAllocationSpy = vi.fn(async () => ok({ releasedQuantity: 5 }));
  const insertTaskSpy = vi.fn(async (_tx: unknown, input: Record<string, unknown>) => ({
    ...input,
    claimedAt: null,
    pickedUpAt: null,
    completedAt: null,
    overrideReasonCode: null,
    overrideReasonExplanation: null,
    lastReclaimedByUserId: null,
    lastReclaimedAt: null,
    lastReclaimReasonCode: null,
    lastReclaimReasonExplanation: null,
    createdAt: new Date("2026-12-21T10:00:00Z"),
    updatedAt: new Date("2026-12-21T10:00:00Z"),
  }));

  const ports: OutboundAppPorts = {
    generateId: () => `11111111-1111-7111-8111-${String(++idCounter).padStart(12, "0")}`,
    now: () => new Date("2026-12-21T10:00:00Z"),
    runInTransaction: async (work) => work("mock-tx"),
    requireWarehouseMember: async () =>
      ok({
        warehouseId: "wh-1",
        activeRole: role,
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
      findPartnerByIdInTx: async (_tx, _whId, partnerId) =>
        partnerId === "partner-supplier"
          ? { id: partnerId, name: "Supp", partnerKind: "supplier", isActive: true }
          : { id: partnerId, name: "Client A", partnerKind: "customer", isActive: true },
      findSkuByIdInTx: async (_tx, _whId, skuId) => ({
        id: skuId,
        skuCode: `SKU-${skuId.slice(0, 4)}`,
        name: "Widget",
        baseUom: "pcs",
        trackBatches: false,
        requiresExpiry: false,
        isActive: true,
      }),
      findPackagingByIdInTx: async () => null,
      findBatchByIdInTx: async () => null,
    },
    topology: {
      findBinByIdInTxForUpdate: async (_tx, _whId, binId) => ({
        id: binId,
        zoneType: "storage",
        canonicalAddress: "STG-01-01-1-A",
        isActive: true,
        isFrozen: false,
      }),
      listActiveBinsByZoneTypeInTx: async () => [],
    },
    inventory: {
      allocateStockFefoFifoInTx: async (_tx, input) => {
        if (input.skuId === "sku-shortfall") {
          return {
            ok: false,
            error: {
              code: "INSUFFICIENT_STOCK",
              message: "Insufficient eligible stock.",
              details: { shortfall: input.requestedQuantity },
            },
          };
        }
        return ok({
          slices: [
            {
              binId: "bin-stg-1",
              skuId: input.skuId,
              batchId: null,
              allocatedQuantity: input.requestedQuantity,
            },
          ],
        });
      },
      releaseStockAllocationInTx: releaseAllocationSpy,
      suggestAndCommitPutawayInTx: async () =>
        ok({
          targetBinId: "bin-stg-1",
          targetBinAddress: "STG-01-01-1-A",
          expectedCommitmentId: "commit-1",
          needsTargetBin: false,
        }),
      transferAllocatedToCartInTx: async () => ok({ ledgerEntryId: "led-1" }),
      transferCartToStagingBinInTx: async () => ok({ ledgerEntryId: "led-2" }),
      transferStagingBinToStagingBinInTx: async () => ok({ ledgerEntryId: "led-3" }),
      dispatchFromExpeditionBinInTx: async () => ok({ ledgerEntryId: "led-4" }),
      writeOffAllocatedShortageInTx: async () => ok({ ledgerEntryId: "led-5" }),
      moveAllocatedToQuarantineInTx: async () => ok({ ledgerEntryId: "led-6" }),
    },
    orders: {
      insertOrderWithLinesInTx: async (_tx, input) => ({
        order: {
          id: input.order.id,
          warehouseId: input.order.warehouseId,
          orderNumber: input.order.orderNumber,
          partnerId: input.order.partnerId,
          status: "new",
          isVip: input.order.isVip,
          isShortShipped: false,
          notes: input.order.notes,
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
          createdByUserId: input.order.createdByUserId,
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
          createdAt: new Date("2026-12-21T10:00:00Z"),
          updatedAt: new Date("2026-12-21T10:00:00Z"),
        },
        lines: input.lines.map((l) => ({
          ...l,
          warehouseId: input.order.warehouseId,
          outboundOrderId: input.order.id,
          createdAt: new Date("2026-12-21T10:00:00Z"),
          updatedAt: new Date("2026-12-21T10:00:00Z"),
        })),
      }),
      findByIdInTxForUpdate: async (_tx, _whId, orderId) => ({
        id: orderId,
        warehouseId: "wh-1",
        orderNumber: "ORD-1",
        partnerId: "partner-1",
        status: orderId === "ord-in-picking" ? "in_picking" : "new",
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
        createdByUserId: "user-1",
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
        createdAt: new Date("2026-12-21T10:00:00Z"),
        updatedAt: new Date("2026-12-21T10:00:00Z"),
      }),
      listLinesByOrderInTxForUpdate: async () => [
        {
          id: "line-1",
          warehouseId: "wh-1",
          outboundOrderId: "ord-1",
          skuId: "sku-1",
          skuPackagingId: null,
          requestedQuantity: 5,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      replaceOrderLinesInTx: async () => {
        throw new Error("unused");
      },
      deleteNewOrderInTx: async () => true,
      updateOrderInTx: async (_tx, _whId, orderId, patch) => ({
        id: orderId,
        warehouseId: "wh-1",
        orderNumber: "ORD-1",
        partnerId: "partner-1",
        status: patch.status ?? "new",
        isVip: patch.isVip ?? false,
        isShortShipped: patch.isShortShipped ?? false,
        notes: null,
        holdKind: patch.holdKind ?? null,
        holdReasonCode: patch.holdReasonCode ?? null,
        holdReasonExplanation: patch.holdReasonExplanation ?? null,
        holdSetByUserId: null,
        holdSetAt: null,
        holdResolutionAction: null,
        holdResolutionReasonCode: null,
        holdResolutionExplanation: null,
        holdResolvedByUserId: null,
        holdResolvedAt: null,
        shortShipReasonCode: null,
        shortShipReasonExplanation: null,
        cancelReasonCode: patch.cancelReasonCode ?? null,
        cancelReasonExplanation: patch.cancelReasonExplanation ?? null,
        createdByUserId: "user-1",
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
        createdAt: new Date("2026-12-21T10:00:00Z"),
        updatedAt: new Date("2026-12-21T10:00:00Z"),
      }),
      transitionPackedToShippedSingleWinnerInTx: async () => null,
    },
    allocations: {
      insertAllocationsBatchInTx: async (_tx, inputs) =>
        inputs.map((i) => ({ ...i, createdAt: new Date(), updatedAt: new Date() })),
      listByOrderInTxForUpdate: async (_tx, _whId, orderId) =>
        orderId === "ord-in-picking"
          ? [
              {
                id: "alloc-cart-1",
                warehouseId: "wh-1",
                outboundOrderId: orderId,
                outboundOrderLineId: "line-1",
                skuId: "sku-1",
                batchId: null,
                stage: "in_cart",
                locationType: "cart_user",
                locationId: "picker-1",
                quantity: 2,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
              {
                id: "alloc-cart-2",
                warehouseId: "wh-1",
                outboundOrderId: orderId,
                outboundOrderLineId: "line-2",
                skuId: "sku-2",
                batchId: null,
                stage: "in_cart",
                locationType: "cart_user",
                locationId: "picker-1",
                quantity: 3,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            ]
          : [],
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
      insertOutboundTaskInTx: insertTaskSpy,
      upsertBlindRecountTaskInTx: async () => "recount-1",
      updateVipByOutboundOrderInTx: async () => 1,
      cancelOpenPickTasksByOutboundOrderInTx: async () => 1,
      findByOutboundOrderIdInTxForUpdate: async () => [],
    },
    queries: {
      listOutboundOrders: async () => ({ items: [], hasNext: false, nextCursor: null }),
      getOutboundOrderDetail: async () => null,
    },
  };

  return { ports, releaseAllocationSpy, insertTaskSpy };
}

describe("T6: outbound order CRUD, allocation, VIP, cancel, and queries", () => {
  it("creates New order for customer partner and rejects supplier-only partner (AC-01, AC-02)", async () => {
    const { ports } = buildMockPorts("wms_operator");
    const created = await createOutboundOrderUseCase(ports, "user-1", "wh-1", {
      orderNumber: "ORD-100",
      partnerId: "partner-1",
      isVip: false,
      lines: [{ skuId: "sku-1", quantity: 5 }],
    });
    expect(created.ok).toBe(true);

    const rejectedSupplier = await createOutboundOrderUseCase(ports, "user-1", "wh-1", {
      orderNumber: "ORD-101",
      partnerId: "partner-supplier",
      isVip: false,
      lines: [{ skuId: "sku-1", quantity: 5 }],
    });
    expect(rejectedSupplier.ok).toBe(false);
  });

  it("allocates 100% FEFO/FIFO and spawns open pick task (AC-01)", async () => {
    const { ports, insertTaskSpy } = buildMockPorts("wms_operator");
    const allocated = await allocateOutboundOrderUseCase(ports, "user-1", "wh-1", "ord-1");
    expect(allocated.ok).toBe(true);
    expect(insertTaskSpy).toHaveBeenCalledWith(
      "mock-tx",
      expect.objectContaining({ taskType: "pick", status: "open" }),
    );
  });

  it("restricts VIP toggle and post-pick cancel to supervisor and spawns bound_pending putbacks (AC-03, AC-15)", async () => {
    const op = buildMockPorts("wms_operator");
    const opVip = await setOutboundOrderVipUseCase(op.ports, "user-1", "wh-1", "ord-1", {
      isVip: true,
    });
    expect(opVip.ok).toBe(false);
    if (!opVip.ok) expect(opVip.error.code).toBe("FORBIDDEN");

    const opPostCancel = await cancelOutboundOrderUseCase(
      op.ports,
      "user-1",
      "wh-1",
      "ord-in-picking",
      { reasonCode: "customer_cancelled" },
    );
    expect(opPostCancel.ok).toBe(false);
    if (!opPostCancel.ok) expect(opPostCancel.error.code).toBe("FORBIDDEN");

    const sup = buildMockPorts("warehouse_manager");
    const supVip = await setOutboundOrderVipUseCase(sup.ports, "sup-1", "wh-1", "ord-1", {
      isVip: true,
    });
    expect(supVip.ok).toBe(true);

    const supPostCancel = await cancelOutboundOrderUseCase(
      sup.ports,
      "sup-1",
      "wh-1",
      "ord-in-picking",
      { reasonCode: "customer_cancelled" },
    );
    expect(supPostCancel.ok).toBe(true);
    expect(sup.insertTaskSpy).toHaveBeenCalledTimes(2);
    expect(sup.insertTaskSpy).toHaveBeenNthCalledWith(
      1,
      "mock-tx",
      expect.objectContaining({ taskType: "putback", status: "in_progress" }),
    );
    expect(sup.insertTaskSpy).toHaveBeenNthCalledWith(
      2,
      "mock-tx",
      expect.objectContaining({ taskType: "putback", status: "bound_pending" }),
    );
  });

  it("reads directory and order detail for any warehouse role (AC-14)", async () => {
    const { ports } = buildMockPorts("inventory_auditor");
    const listRes = await listOutboundOrdersUseCase(ports, "user-1", "wh-1", {});
    expect(listRes.ok).toBe(true);

    const detailRes = await getOutboundOrderUseCase(ports, "user-1", "wh-1", "ord-missing");
    expect(detailRes.ok).toBe(false);
    if (!detailRes.ok) expect(detailRes.error.code).toBe("NOT_FOUND");
  });
});
