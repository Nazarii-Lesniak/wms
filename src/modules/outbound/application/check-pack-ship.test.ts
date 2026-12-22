import { describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";
import { reportCheckerDiscrepancyUseCase, verifyPickedOrderUseCase } from "./checking";
import {
  confirmOrderShipmentUseCase,
  getOrderParcelLabelMetadataUseCase,
  packAndStageOrderUseCase,
} from "./packing-and-shipping";
import type { OutboundAppPorts } from "./ports";
import { resolveOutboundSupervisorHoldUseCase } from "./supervisor-holds";
import type { OutboundOrderEntity } from "./types";

function makeCheckPackShipPorts(overrides?: {
  role?: string;
  orderStatus?: OutboundOrderEntity["status"];
  holdKind?: OutboundOrderEntity["holdKind"];
  batchHeld?: boolean;
  hasQuarantineBin?: boolean;
  singleWinnerReturnsNull?: boolean;
}) {
  let idCounter = 0;
  const moveQuarantineSpy = vi.fn(async () => ok({ ledgerEntryId: "led-q" }));
  const writeOffSpy = vi.fn(async () => ok({ ledgerEntryId: "led-w" }));
  const moveStagingSpy = vi.fn(async () => ok({ ledgerEntryId: "led-s" }));
  const dispatchSpy = vi.fn(async () => ok({ ledgerEntryId: "led-d" }));
  const insertTaskSpy = vi.fn(async (_tx: unknown, input: Record<string, unknown>) => input);
  const insertParcelSpy = vi.fn(
    async (_tx: unknown, parcels: readonly unknown[], items: readonly unknown[]) => ({
      parcels: parcels as never[],
      items: items as never[],
    }),
  );

  const status = overrides?.orderStatus ?? "picked";
  const stage = status === "packed" ? ("staged_expedition" as const) : ("staged_packing" as const);
  const binId = status === "packed" ? "bin-exp-1" : "bin-pack-1";

  const ports: OutboundAppPorts = {
    generateId: () => `11111111-1111-7111-8111-${String(++idCounter).padStart(12, "0")}`,
    now: () => new Date("2026-12-21T10:00:00Z"),
    runInTransaction: async (work) => work("mock-tx"),
    requireWarehouseMember: async () =>
      ok({
        warehouseId: "wh-1",
        activeRole: overrides?.role ?? "checker",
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
      findBinByIdInTxForUpdate: async (_tx, _whId, id) => ({
        id,
        zoneType: id.includes("exp")
          ? "expedition"
          : id.includes("quar")
            ? "quarantine"
            : "packing",
        canonicalAddress: id.toUpperCase(),
        isActive: true,
        isFrozen: false,
      }),
      listActiveBinsByZoneTypeInTx: async (_tx, _whId, zoneType) => {
        if (zoneType === "quarantine" && overrides?.hasQuarantineBin === false) {
          return [];
        }
        return [
          {
            id: `bin-${zoneType}-1`,
            canonicalAddress: `${zoneType.toUpperCase()}-01-01-1-A`,
            isActive: true,
            isFrozen: false,
          },
        ];
      },
    },
    inventory: {
      allocateStockFefoFifoInTx: async () => ok({ slices: [] }),
      releaseStockAllocationInTx: async () => ok({ releasedQuantity: 1 }),
      suggestAndCommitPutawayInTx: async () =>
        ok({
          targetBinId: "bin-stg-1",
          targetBinAddress: "STG-1",
          expectedCommitmentId: "c-1",
          needsTargetBin: false,
        }),
      transferAllocatedToCartInTx: async () => ok({ ledgerEntryId: "l-1" }),
      transferCartToStagingBinInTx: async () => ok({ ledgerEntryId: "l-2" }),
      transferStagingBinToStagingBinInTx: moveStagingSpy,
      dispatchFromExpeditionBinInTx: dispatchSpy,
      writeOffAllocatedShortageInTx: writeOffSpy,
      moveAllocatedToQuarantineInTx: moveQuarantineSpy,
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
        status,
        isVip: false,
        isShortShipped: false,
        notes: null,
        holdKind: overrides?.holdKind ?? null,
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
      updateOrderInTx: async (_tx, _whId, orderId, patch) => ({
        id: orderId,
        warehouseId: "wh-1",
        orderNumber: "ORD-1",
        partnerId: "p-1",
        status: patch.status ?? status,
        isVip: false,
        isShortShipped: Boolean(patch.isShortShipped),
        notes: null,
        holdKind: patch.holdKind === undefined ? (overrides?.holdKind ?? null) : patch.holdKind,
        holdReasonCode: patch.holdReasonCode ?? null,
        holdReasonExplanation: null,
        holdSetByUserId: null,
        holdSetAt: null,
        holdResolutionAction: patch.holdResolutionAction ?? null,
        holdResolutionReasonCode: patch.holdResolutionReasonCode ?? null,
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
      transitionPackedToShippedSingleWinnerInTx: async () =>
        overrides?.singleWinnerReturnsNull
          ? null
          : {
              id: "ord-1",
              warehouseId: "wh-1",
              orderNumber: "ORD-1",
              partnerId: "p-1",
              status: "shipped",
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
              shippedByUserId: "loader-1",
              shippedAt: new Date(),
              cancelledByUserId: null,
              cancelledAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
    },
    allocations: {
      insertAllocationsBatchInTx: async (_tx, inputs) =>
        inputs.map((i) => ({ ...i, createdAt: new Date(), updatedAt: new Date() })),
      listByOrderInTxForUpdate: async () => [
        {
          id: "alloc-1",
          warehouseId: "wh-1",
          outboundOrderId: "ord-1",
          outboundOrderLineId: "line-1",
          skuId: "sku-1",
          batchId: overrides?.batchHeld ? "batch-1" : null,
          stage,
          locationType: "bin",
          locationId: binId,
          quantity: 5,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      updateAllocationInTx: async () => null,
    },
    parcels: {
      insertParcelsBatchInTx: insertParcelSpy,
      listParcelsByOrderInTxForUpdate: async () => [
        {
          id: "p-1",
          warehouseId: "wh-1",
          outboundOrderId: "ord-1",
          parcelSequence: 1,
          totalParcels: 2,
          parcelBarcode: "ORD1-P1",
          expeditionBinId: "bin-exp-1",
          status: "active",
          packedByUserId: "packer-1",
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: "p-2",
          warehouseId: "wh-1",
          outboundOrderId: "ord-1",
          parcelSequence: 2,
          totalParcels: 2,
          parcelBarcode: "ORD1-P2",
          expeditionBinId: "bin-exp-1",
          status: "active",
          packedByUserId: "packer-1",
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      updateParcelsStatusByOrderInTx: async () => 2,
    },
    discrepancies: {
      insertDiscrepancyInTx: async (_tx, input) => ({
        ...input,
        reportedAt: new Date(),
        resolutionStatus: "open",
        targetQuarantineBinId: null,
        resolvedByUserId: null,
        resolvedAt: null,
        resolutionReasonCode: null,
        resolutionReasonExplanation: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      listOpenByOrderInTxForUpdate: async () => [
        {
          id: "disc-1",
          warehouseId: "wh-1",
          outboundOrderId: "ord-1",
          outboundOrderLineId: "line-1",
          skuId: "sku-1",
          batchId: null,
          sourcePackingBinId: "bin-pack-1",
          discrepancyKind: "damaged",
          quantity: 1,
          reasonCode: "damaged_during_picking",
          reasonExplanation: null,
          reportedByUserId: "checker-1",
          reportedAt: new Date(),
          resolutionStatus: "open",
          targetQuarantineBinId: null,
          resolvedByUserId: null,
          resolvedAt: null,
          resolutionReasonCode: null,
          resolutionReasonExplanation: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      resolveOpenByOrderInTx: async () => 1,
    },
    tasks: {
      insertOutboundTaskInTx: insertTaskSpy,
      upsertBlindRecountTaskInTx: async () => "recount-1",
      updateVipByOutboundOrderInTx: async () => 0,
      cancelOpenPickTasksByOutboundOrderInTx: async () => 0,
      findByOutboundOrderIdInTxForUpdate: async () => [],
    },
    queries: {
      listOutboundOrders: async () => ({ items: [], hasNext: false, nextCursor: null }),
      getOutboundOrderDetail: async () => ({
        order: {
          id: "ord-1",
          warehouseId: "wh-1",
          orderNumber: "ORD-1",
          partnerId: "p-1",
          status: "packed",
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
        },
        partnerName: "Client A",
        lines: [],
        allocations: [],
        parcels: [
          {
            id: "p-1",
            parcelSequence: 1,
            totalParcels: 1,
            parcelBarcode: "ORD1-P1",
            expeditionBinId: "bin-exp-1",
            expeditionBinCode: "EXP-01-01-1-A",
            status: "active",
            items: [
              {
                id: "pi-1",
                outboundOrderLineId: "line-1",
                skuId: "sku-1",
                skuCode: "SKU-1",
                batchId: null,
                batchNumber: null,
                quantity: 5,
              },
            ],
          },
        ],
        discrepancies: [],
      }),
    },
  };

  return {
    ports,
    moveQuarantineSpy,
    writeOffSpy,
    moveStagingSpy,
    dispatchSpy,
    insertTaskSpy,
    insertParcelSpy,
  };
}

describe("T8: Checker, Supervisor Hold, Packer, and Loader/Shipper use cases", () => {
  it("verifies Picked -> Checked and trips Batch Hold when lot is held (AC-07, AC-16c)", async () => {
    const okChecker = makeCheckPackShipPorts({ role: "checker", orderStatus: "picked" });
    const res = await verifyPickedOrderUseCase(okChecker.ports, "checker-1", "wh-1", "ord-1", {
      verifiedItems: [
        { outboundOrderLineId: "line-1", skuId: "sku-1", batchId: null, quantity: 5 },
      ],
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.status).toBe("checked");

    const heldChecker = makeCheckPackShipPorts({
      role: "checker",
      orderStatus: "picked",
      batchHeld: true,
    });
    const heldRes = await verifyPickedOrderUseCase(
      heldChecker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        verifiedItems: [
          { outboundOrderLineId: "line-1", skuId: "sku-1", batchId: "batch-1", quantity: 5 },
        ],
      },
    );
    expect(heldRes.ok).toBe(true);
    if (heldRes.ok) expect(heldRes.value.holdKind).toBe("batch_hold");
  });

  it("flags Checker discrepancy and resolves hold via Quarantine / Short-Shipped (AC-08)", async () => {
    const checker = makeCheckPackShipPorts({ role: "checker", orderStatus: "picked" });
    const flagged = await reportCheckerDiscrepancyUseCase(
      checker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        outboundOrderLineId: "line-1",
        skuId: "sku-1",
        batchId: null,
        discrepancyKind: "damaged",
        quantity: 1,
        reasonCode: "damaged_during_picking",
      },
    );
    expect(flagged.ok).toBe(true);

    const noQuar = makeCheckPackShipPorts({
      role: "warehouse_manager",
      orderStatus: "picked",
      holdKind: "checker_discrepancy",
      hasQuarantineBin: false,
    });
    const blocked = await resolveOutboundSupervisorHoldUseCase(
      noQuar.ports,
      "sup-1",
      "wh-1",
      "ord-1",
      {
        action: "approved_short_ship",
        reasonCode: "approved_short_ship",
      },
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.code).toBe("CONFLICT");

    const sup = makeCheckPackShipPorts({
      role: "warehouse_manager",
      orderStatus: "picked",
      holdKind: "checker_discrepancy",
      hasQuarantineBin: true,
    });
    const resolved = await resolveOutboundSupervisorHoldUseCase(
      sup.ports,
      "sup-1",
      "wh-1",
      "ord-1",
      {
        action: "approved_short_ship",
        reasonCode: "approved_short_ship",
      },
    );
    expect(resolved.ok).toBe(true);
    expect(sup.moveQuarantineSpy).toHaveBeenCalledTimes(1);
  });

  it("packs 1..N parcels, fetches label metadata, and confirms single-winner Shipped (AC-09, AC-11, AC-12)", async () => {
    const packer = makeCheckPackShipPorts({ role: "packer", orderStatus: "checked" });
    const packed = await packAndStageOrderUseCase(packer.ports, "packer-1", "wh-1", "ord-1", {
      expeditionBinId: "bin-exp-1",
      parcels: [
        { items: [{ outboundOrderLineId: "line-1", skuId: "sku-1", batchId: null, quantity: 3 }] },
        { items: [{ outboundOrderLineId: "line-1", skuId: "sku-1", batchId: null, quantity: 2 }] },
      ],
    });
    expect(packed.ok).toBe(true);
    expect(packer.insertParcelSpy).toHaveBeenCalledTimes(1);
    expect(packer.moveStagingSpy).toHaveBeenCalledTimes(1);

    const meta = await getOrderParcelLabelMetadataUseCase(
      packer.ports,
      "packer-1",
      "wh-1",
      "ord-1",
    );
    expect(meta.ok).toBe(true);
    if (meta.ok) expect(meta.value.parcels).toHaveLength(1);

    const loader = makeCheckPackShipPorts({ role: "loader", orderStatus: "packed" });
    const shipped = await confirmOrderShipmentUseCase(loader.ports, "loader-1", "wh-1", "ord-1", {
      scannedParcelBarcodes: ["ORD1-P1", "ORD1-P2"],
    });
    expect(shipped.ok).toBe(true);
    expect(loader.dispatchSpy).toHaveBeenCalledTimes(1);

    const loser = makeCheckPackShipPorts({
      role: "loader",
      orderStatus: "packed",
      singleWinnerReturnsNull: true,
    });
    const lostRes = await confirmOrderShipmentUseCase(loser.ports, "loader-1", "wh-1", "ord-1", {
      scannedParcelBarcodes: ["ORD1-P1", "ORD1-P2"],
    });
    expect(lostRes.ok).toBe(false);
    if (!lostRes.ok) expect(lostRes.error.code).toBe("CONFLICT");
  });

  it("re-allocates released In Picking shortfalls on reallocated_resumed and validates other reason codes (S1-02)", async () => {
    const sup = makeCheckPackShipPorts({
      role: "warehouse_manager",
      orderStatus: "in_picking",
      holdKind: "soft_freeze",
    });
    // Simulate all storage allocations already released when Soft Freeze triggered during In Picking
    sup.ports.allocations.listByOrderInTxForUpdate = async () => [];
    sup.ports.orders.listLinesByOrderInTxForUpdate = async () => [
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
    ];
    const allocateSpy = vi.fn(async () =>
      ok({
        slices: [{ binId: "bin-alt-1", skuId: "sku-1", batchId: null, allocatedQuantity: 5 }],
      }),
    );
    sup.ports.inventory.allocateStockFefoFifoInTx = allocateSpy;

    const resumed = await resolveOutboundSupervisorHoldUseCase(
      sup.ports,
      "sup-1",
      "wh-1",
      "ord-1",
      {
        action: "reallocated_resumed",
        reasonCode: "replenished_reallocated",
      },
    );
    expect(resumed.ok).toBe(true);
    expect(allocateSpy).toHaveBeenCalledWith(
      "mock-tx",
      expect.objectContaining({
        skuId: "sku-1",
        requestedQuantity: 5,
        mode: "all_or_nothing",
      }),
    );

    const invalidOther = await resolveOutboundSupervisorHoldUseCase(
      sup.ports,
      "sup-1",
      "wh-1",
      "ord-1",
      {
        action: "cancelled",
        reasonCode: "cancelled_by_supervisor",
        cancelReasonCode: "other",
      },
    );
    expect(invalidOther.ok).toBe(false);
    if (!invalidOther.ok) expect(invalidOther.error.code).toBe("VALIDATION_ERROR");
  });

  it("validates and persists multi-item Checker discrepancies atomically in one transaction (S2-02)", async () => {
    const checker = makeCheckPackShipPorts({ role: "checker", orderStatus: "picked" });
    const rateLimitSpy = vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 }));
    let runInTransactionCalls = 0;
    const originalRunInTransaction = checker.ports.runInTransaction;
    const insertDiscrepancySpy = vi.fn(checker.ports.discrepancies.insertDiscrepancyInTx);
    checker.ports.consumeWriteRateLimit = rateLimitSpy;
    checker.ports.runInTransaction = <TResult>(
      work: (transaction: unknown) => Promise<TResult>,
    ) => {
      runInTransactionCalls += 1;
      return originalRunInTransaction(work);
    };
    checker.ports.discrepancies.insertDiscrepancyInTx = insertDiscrepancySpy;
    checker.ports.discrepancies.listOpenByOrderInTxForUpdate = async () => [];

    // Item 2 with reasonCode "other" and no explanation must fail BEFORE rate limit or tx
    const invalidOtherBatch = await reportCheckerDiscrepancyUseCase(
      checker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        items: [
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "damaged",
            quantity: 1,
            reasonCode: "damaged_during_picking",
          },
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "shortage",
            quantity: 1,
            reasonCode: "other",
          },
        ],
      },
    );
    expect(invalidOtherBatch.ok).toBe(false);
    if (!invalidOtherBatch.ok) expect(invalidOtherBatch.error.code).toBe("VALIDATION_ERROR");
    expect(rateLimitSpy).not.toHaveBeenCalled();
    expect(runInTransactionCalls).toBe(0);
    expect(insertDiscrepancySpy).not.toHaveBeenCalled();

    // Non-positive or non-integer quantity must fail at use-case boundary before rate limit or tx
    const invalidQuantity = await reportCheckerDiscrepancyUseCase(
      checker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        items: [
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "damaged",
            quantity: 0,
            reasonCode: "damaged_during_picking",
          },
        ],
      },
    );
    expect(invalidQuantity.ok).toBe(false);
    if (!invalidQuantity.ok) expect(invalidQuantity.error.code).toBe("VALIDATION_ERROR");
    expect(rateLimitSpy).not.toHaveBeenCalled();
    expect(runInTransactionCalls).toBe(0);

    // Supplied sourcePackingBinId must match a staged Packing bin for that lot
    const wrongPackingBin = await reportCheckerDiscrepancyUseCase(
      checker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        items: [
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            sourcePackingBinId: "non-existent-packing-bin",
            discrepancyKind: "damaged",
            quantity: 1,
            reasonCode: "damaged_during_picking",
          },
        ],
      },
    );
    expect(wrongPackingBin.ok).toBe(false);
    if (!wrongPackingBin.ok) expect(wrongPackingBin.error.code).toBe("VALIDATION_ERROR");
    expect(insertDiscrepancySpy).not.toHaveBeenCalled();
    expect(rateLimitSpy).toHaveBeenCalledTimes(1);
    expect(runInTransactionCalls).toBe(1);

    // Total staged quantity is 5; item1=3 + item2=3 = 6 > 5 -> must reject with 0 inserts
    const rejected = await reportCheckerDiscrepancyUseCase(
      checker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        items: [
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "damaged",
            quantity: 3,
            reasonCode: "damaged_during_picking",
          },
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "shortage",
            quantity: 3,
            reasonCode: "missing_units",
          },
        ],
      },
    );
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.error.code).toBe("VALIDATION_ERROR");
    expect(insertDiscrepancySpy).not.toHaveBeenCalled();
    expect(rateLimitSpy).toHaveBeenCalledTimes(2);
    expect(runInTransactionCalls).toBe(2);

    // Pre-existing open discrepancy (2) + item1 (2) + item2 (2) = 6 > 5 -> must reject with 0 inserts
    checker.ports.discrepancies.listOpenByOrderInTxForUpdate = async () => [
      {
        id: "disc-existing",
        warehouseId: "wh-1",
        outboundOrderId: "ord-1",
        outboundOrderLineId: "line-1",
        skuId: "sku-1",
        batchId: null,
        sourcePackingBinId: "bin-pack-1",
        discrepancyKind: "damaged",
        quantity: 2,
        reasonCode: "damaged_during_picking",
        reasonExplanation: null,
        reportedByUserId: "checker-1",
        reportedAt: new Date("2026-12-22T10:00:00Z"),
        resolutionStatus: "open",
        targetQuarantineBinId: null,
        resolvedAt: null,
        resolvedByUserId: null,
        resolutionReasonCode: null,
        resolutionReasonExplanation: null,
        createdAt: new Date("2026-12-22T10:00:00Z"),
        updatedAt: new Date("2026-12-22T10:00:00Z"),
      },
    ];
    const rejectedWithOpen = await reportCheckerDiscrepancyUseCase(
      checker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        items: [
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "damaged",
            quantity: 2,
            reasonCode: "damaged_during_picking",
          },
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "shortage",
            quantity: 2,
            reasonCode: "missing_units",
          },
        ],
      },
    );
    expect(rejectedWithOpen.ok).toBe(false);
    if (!rejectedWithOpen.ok) expect(rejectedWithOpen.error.code).toBe("VALIDATION_ERROR");
    expect(insertDiscrepancySpy).not.toHaveBeenCalled();

    // Valid batch: 0 open + item1=2 + item2=2 = 4 <= 5 -> single tx, single rate-limit check, 2 inserts
    checker.ports.discrepancies.listOpenByOrderInTxForUpdate = async () => [];
    const txBeforeValid = runInTransactionCalls;
    const rateBeforeValid = rateLimitSpy.mock.calls.length;
    const accepted = await reportCheckerDiscrepancyUseCase(
      checker.ports,
      "checker-1",
      "wh-1",
      "ord-1",
      {
        items: [
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            sourcePackingBinId: "bin-pack-1",
            discrepancyKind: "damaged",
            quantity: 2,
            reasonCode: "damaged_during_picking",
          },
          {
            outboundOrderLineId: "line-1",
            skuId: "sku-1",
            batchId: null,
            discrepancyKind: "shortage",
            quantity: 2,
            reasonCode: "missing_units",
          },
        ],
      },
    );
    expect(accepted.ok).toBe(true);
    if (accepted.ok) {
      expect(accepted.value.discrepancies).toHaveLength(2);
    }
    expect(insertDiscrepancySpy).toHaveBeenCalledTimes(2);
    expect(runInTransactionCalls - txBeforeValid).toBe(1);
    expect(rateLimitSpy.mock.calls.length - rateBeforeValid).toBe(1);
  });
});
