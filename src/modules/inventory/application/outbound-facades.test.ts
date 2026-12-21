import { describe, expect, it, vi } from "vitest";
import { RATE_LIMIT_POLICIES } from "@/modules/auth";
import {
  getVisibleNavigationGroups,
  OPERATIONAL_ROLES,
  UPCOMING_MODULE_SEGMENTS,
} from "@/modules/warehouses";
import { createAppError, err } from "@/shared/errors";
import { createManualStockMoveUseCase } from "./manual-move-use-cases";
import {
  dispatchFromExpeditionBinInTxUseCase,
  moveAllocatedToQuarantineInTxUseCase,
  transferAllocatedToCartInTxUseCase,
  transferBetweenVirtualCartsInTxUseCase,
  transferCartToStagingBinInTxUseCase,
  transferStagingBinToStagingBinInTxUseCase,
  writeOffAllocatedShortageInTxUseCase,
} from "./outbound-transfers";
import type { InventoryAppPorts, StockLedgerRecord, StockQuantRecord } from "./ports";

function buildQuant(overrides: Partial<StockQuantRecord> = {}): StockQuantRecord {
  const quantityOnHand = overrides.quantityOnHand ?? 10;
  const quantityAllocated = overrides.quantityAllocated ?? 5;
  return {
    id: "quant-1",
    warehouseId: "wh-1",
    locationType: "bin",
    locationId: "bin-stg",
    skuId: "sku-1",
    batchId: null,
    qualityStatus: "good",
    quantityOnHand,
    quantityAllocated,
    quantityAvailable: overrides.quantityAvailable ?? quantityOnHand - quantityAllocated,
    quantityExpected: 0,
    earliestReceiptAt: new Date("2026-12-10T08:00:00Z"),
    createdAt: new Date("2026-12-10T08:00:00Z"),
    updatedAt: new Date("2026-12-10T08:00:00Z"),
    ...overrides,
  };
}

function createMockInventoryPorts(quants: StockQuantRecord[]): {
  ports: InventoryAppPorts;
  updateSpy: ReturnType<typeof vi.fn>;
  ledgerSpy: ReturnType<typeof vi.fn>;
} {
  let idCounter = 0;
  const updateSpy = vi.fn(
    async (
      _tx: unknown,
      _whId: string,
      quantId: string,
      patch: {
        quantityOnHand: number;
        quantityAllocated: number;
        quantityExpected: number;
        earliestReceiptAt: Date | null;
      },
    ) => {
      const existing = quants.find((q) => q.id === quantId) ?? buildQuant({ id: quantId });
      return {
        ...existing,
        ...patch,
        quantityAvailable: patch.quantityOnHand - patch.quantityAllocated,
      };
    },
  );
  const ledgerSpy = vi.fn(
    async (
      _tx: unknown,
      input: Omit<StockLedgerRecord, "createdAt">,
    ): Promise<StockLedgerRecord> => ({
      ...input,
      createdAt: new Date("2026-12-21T10:00:00Z"),
    }),
  );

  const ports: InventoryAppPorts = {
    generateId: () => `gen-${++idCounter}`,
    now: () => new Date("2026-12-21T10:00:00Z"),
    runInTransaction: async (work) => work("mock-tx"),
    requireWarehouseMember: async () => ({
      ok: true,
      value: {
        warehouseId: "wh-1",
        activeRole: "picker",
        isSandbox: false,
        timezone: "Europe/Kyiv",
      },
    }),
    lockWarehouseForUpdate: async () => ({ id: "wh-1", timezone: "Europe/Kyiv", isSandbox: false }),
    writeRateLimit: {
      consumeWriteAttempt: async () => ({
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: 59,
      }),
    },
    topology: {
      findZoneByIdInTx: async () => null,
      findBinByIdInTx: async () => null,
      findBinByIdInTxForUpdate: async (_tx, _whId, binId) => ({
        id: binId,
        warehouseId: "wh-1",
        zoneId: "zone-1",
        zoneType: binId.includes("pack")
          ? "packing"
          : binId.includes("exp")
            ? "expedition"
            : binId.includes("quar")
              ? "quarantine"
              : "storage",
        canonicalAddress: binId.toUpperCase(),
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
        isActive: true,
        isFrozen: false,
      }),
    },
    catalog: {
      findSkuByIdInTx: async (_tx, _whId, skuId) => ({
        id: skuId,
        warehouseId: "wh-1",
        categoryId: null,
        skuCode: "SKU-1",
        name: "Item 1",
        baseUom: "pcs",
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
        trackBatches: false,
        requiresExpiry: false,
        isActive: true,
      }),
      findCategoryByIdInTx: async () => null,
      findPackagingByIdInTx: async () => null,
      findBatchByIdInTx: async () => null,
    },
    putawayRules: {
      findByIdInTxForUpdate: async () => null,
      findActiveStaticRuleForBinInTx: async () => null,
      hasActiveStaticRuleForBinAndSkuInTx: async () => false,
      listActiveForCascadeInTx: async () => [],
      hasLedgerOrExpectedReferencesInTx: async () => false,
      insertRule: async () => {
        throw new Error("not used");
      },
      updateRule: async () => null,
      deleteRule: async () => false,
    },
    stockQuants: {
      ensureAndLockQuantsInTx: async (_tx, _whId, keys) =>
        keys.map((key, idx) => {
          const match = quants.find(
            (q) =>
              q.locationType === key.locationType &&
              q.locationId === key.locationId &&
              q.qualityStatus === key.qualityStatus,
          );
          return (
            match ??
            buildQuant({
              id: `ensured-${idx}`,
              locationType: key.locationType,
              locationId: key.locationId,
              qualityStatus: key.qualityStatus,
              quantityOnHand: 0,
              quantityAllocated: 0,
              earliestReceiptAt: null,
            })
          );
        }),
      lockQuantByNaturalKeyIfExistsInTx: async (_tx, _whId, key) =>
        quants.find(
          (q) =>
            q.locationType === key.locationType &&
            q.locationId === key.locationId &&
            q.qualityStatus === key.qualityStatus,
        ) ?? null,
      updateQuantBalancesInTx: updateSpy,
      listFefoCandidatesInTxForUpdate: async () => [],
      listFefoCandidatesReadOnly: async () => [],
      listPutawayCandidateBinsInTx: async () => [],
      getBinLoadTotalsInTx: async () => ({ existingWeightKg: 0, hasUnweighedStock: false }),
    },
    stockLedger: {
      insertEntryInTx: ledgerSpy,
    },
    expectedCommitments: {
      insertCommitmentInTx: async () => {
        throw new Error("not used");
      },
      findByIdInTxForUpdate: async () => null,
      listActiveByBinInTxForUpdate: async () => [],
      updateCommitmentStatusInTx: async () => null,
      redirectCommitmentBinInTx: async () => null,
    },
    reservationRelocation: {
      relocateAllocatedStockInTx: async () => ({ ok: true, value: undefined }),
    },
  };

  return { ports, updateSpy, ledgerSpy };
}

describe("T4: auth, warehouses, topology, and inventory outbound facades", () => {
  it("configures outbound_write rate limit and enables outbound visibility for all 9 roles (AC-15)", () => {
    expect(RATE_LIMIT_POLICIES.outbound_write).toEqual({
      scope: "outbound_write",
      maxAttempts: 60,
      windowSeconds: 60,
    });
    expect(UPCOMING_MODULE_SEGMENTS).not.toContain("outbound");
    for (const role of OPERATIONAL_ROLES) {
      const groups = getVisibleNavigationGroups(role);
      const allItems = groups.flatMap((g) => g.items);
      expect(allItems.some((item) => item.key === "outbound")).toBe(true);
    }
  });

  it("runs all 7 *InTx outbound primitives preserving allocated counts on physical bins and 0 on cart (AC-04, AC-09, AC-11, AC-16)", async () => {
    // 1. Storage (allocated=5) -> cart_user (allocated=0)
    const step1 = createMockInventoryPorts([
      buildQuant({
        id: "q-stg",
        locationType: "bin",
        locationId: "bin-stg",
        quantityOnHand: 10,
        quantityAllocated: 5,
      }),
    ]);
    const r1 = await transferAllocatedToCartInTxUseCase(step1.ports, {
      transaction: "mock-tx",
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-stg",
      skuId: "sku-1",
      batchId: null,
      quantity: 4,
      operationReference: "outbound_order:ord-1",
    });
    expect(r1.ok).toBe(true);
    expect(step1.updateSpy).toHaveBeenCalledWith(
      "mock-tx",
      "wh-1",
      "q-stg",
      expect.objectContaining({ quantityOnHand: 6, quantityAllocated: 1 }),
    );

    // 2. cart_user -> Packing Bin (both on_hand and allocated increment on Packing bin)
    const step2 = createMockInventoryPorts([
      buildQuant({
        id: "q-cart",
        locationType: "cart_user",
        locationId: "user-1",
        quantityOnHand: 4,
        quantityAllocated: 0,
      }),
    ]);
    const r2 = await transferCartToStagingBinInTxUseCase(step2.ports, {
      transaction: "mock-tx",
      warehouseId: "wh-1",
      actorUserId: "user-1",
      cartUserId: "user-1",
      destinationBinId: "bin-pack-1",
      skuId: "sku-1",
      batchId: null,
      quantity: 4,
      operationReference: "outbound_order:ord-1",
    });
    expect(r2.ok).toBe(true);
    expect(step2.updateSpy).toHaveBeenCalledWith(
      "mock-tx",
      "wh-1",
      expect.any(String),
      expect.objectContaining({ quantityAllocated: 4, quantityOnHand: 4 }),
    );

    // 3. Packing Bin -> Expedition Bin
    const step3 = createMockInventoryPorts([
      buildQuant({
        id: "q-pack",
        locationType: "bin",
        locationId: "bin-pack-1",
        quantityOnHand: 4,
        quantityAllocated: 4,
      }),
    ]);
    const r3 = await transferStagingBinToStagingBinInTxUseCase(step3.ports, {
      transaction: "mock-tx",
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-pack-1",
      destinationBinId: "bin-exp-1",
      skuId: "sku-1",
      batchId: null,
      quantity: 4,
      operationReference: "outbound_order:ord-1",
    });
    expect(r3.ok).toBe(true);

    // 4. Expedition Bin -> shipped
    const step4 = createMockInventoryPorts([
      buildQuant({
        id: "q-exp",
        locationType: "bin",
        locationId: "bin-exp-1",
        quantityOnHand: 4,
        quantityAllocated: 4,
      }),
    ]);
    const r4 = await dispatchFromExpeditionBinInTxUseCase(step4.ports, {
      transaction: "mock-tx",
      warehouseId: "wh-1",
      actorUserId: "user-1",
      expeditionBinId: "bin-exp-1",
      skuId: "sku-1",
      batchId: null,
      quantity: 4,
      operationReference: "outbound_order:ord-1",
    });
    expect(r4.ok).toBe(true);
    expect(step4.ledgerSpy).toHaveBeenCalledWith(
      "mock-tx",
      expect.objectContaining({ toLocationType: "shipped", movementKind: "dispatch" }),
    );

    // 5. Virtual cart -> virtual cart handoff
    const step5 = createMockInventoryPorts([
      buildQuant({
        id: "q-cart-a",
        locationType: "cart_user",
        locationId: "user-1",
        quantityOnHand: 4,
        quantityAllocated: 0,
      }),
    ]);
    const r5 = await transferBetweenVirtualCartsInTxUseCase(step5.ports, {
      transaction: "mock-tx",
      warehouseId: "wh-1",
      actorUserId: "sup-1",
      fromCartUserId: "user-1",
      toCartUserId: "user-2",
      skuId: "sku-1",
      batchId: null,
      quantity: 4,
      reasonCode: "outbound_cart_handoff",
      operationReference: "outbound_order:ord-1",
    });
    expect(r5.ok).toBe(true);

    // 6. Allocated shortage -> lost_and_found
    const step6 = createMockInventoryPorts([
      buildQuant({
        id: "q-pack-short",
        locationType: "bin",
        locationId: "bin-pack-1",
        quantityOnHand: 4,
        quantityAllocated: 4,
      }),
    ]);
    const r6 = await writeOffAllocatedShortageInTxUseCase(step6.ports, {
      transaction: "mock-tx",
      warehouseId: "wh-1",
      actorUserId: "sup-1",
      binId: "bin-pack-1",
      skuId: "sku-1",
      batchId: null,
      quantity: 1,
      reasonCode: "outbound_shortage_write_off",
      reasonExplanation: null,
      operationReference: "outbound_order:ord-1",
    });
    expect(r6.ok).toBe(true);

    // 7. Allocated damaged/held -> Quarantine Bin
    const step7 = createMockInventoryPorts([
      buildQuant({
        id: "q-pack-dmg",
        locationType: "bin",
        locationId: "bin-pack-1",
        quantityOnHand: 3,
        quantityAllocated: 3,
      }),
    ]);
    const r7 = await moveAllocatedToQuarantineInTxUseCase(step7.ports, {
      transaction: "mock-tx",
      warehouseId: "wh-1",
      actorUserId: "sup-1",
      sourceLocationType: "bin",
      sourceLocationId: "bin-pack-1",
      quarantineBinId: "bin-quar-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "defect",
      quantity: 1,
      reasonCode: "outbound_damaged_quarantine",
      reasonExplanation: null,
      operationReference: "outbound_order:ord-1",
    });
    expect(r7.ok).toBe(true);
  });

  it("blocks manual stock move pre-mutation when ReservationRelocationPort returns err (AC-16a)", async () => {
    const { ports, updateSpy } = createMockInventoryPorts([
      buildQuant({
        id: "q-src",
        locationType: "bin",
        locationId: "bin-1",
        quantityOnHand: 10,
        quantityAllocated: 5,
      }),
    ]);
    const blockedPorts: InventoryAppPorts = {
      ...ports,
      reservationRelocation: {
        relocateAllocatedStockInTx: async () =>
          err(
            createAppError(
              "CONFLICT",
              "Cannot move stock allocated to an active In Picking order.",
            ),
          ),
      },
    };
    const result = await createManualStockMoveUseCase(blockedPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-1",
      destinationBinId: "bin-2",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 8,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("CONFLICT");
    }
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
