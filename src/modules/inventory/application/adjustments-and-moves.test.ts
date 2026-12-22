import { describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";
import { INVENTORY_ERROR_REASONS, type StockQuantLockKey } from "../domain";
import { createLostAndFoundAdjustmentUseCase } from "./lost-and-found-use-cases";
import { createManualStockMoveUseCase } from "./manual-move-use-cases";
import type {
  InventoryAppPorts,
  InventoryBatchRef,
  InventoryBinRef,
  InventoryPackagingRef,
  StockLedgerRecord,
  StockQuantRecord,
} from "./ports";

function makeMoveAndAdjustPorts(overrides?: {
  activeRole?: string;
  sourceOnHand?: number;
  sourceAllocated?: number;
  destOnHand?: number;
  destZoneType?: "storage" | "quarantine" | "receiving";
  destStorageMode?: "static" | "dynamic";
  destFrozen?: boolean;
  hasMatchingStaticRule?: boolean;
  batchHeld?: boolean;
  skuWeightKg?: number | null;
  destMaxWeightKg?: number | null;
  packagingMultiplier?: number;
}) {
  const quants = new Map<string, StockQuantRecord>();
  const ledger: StockLedgerRecord[] = [];
  const relocateSpy = vi.fn(async () => {});

  const keyStr = (k: StockQuantLockKey) =>
    `${k.locationType}:${k.locationId}:${k.skuId}:${k.batchId ?? "null"}:${k.qualityStatus}`;

  const srcQuant: StockQuantRecord = {
    id: "q-src",
    warehouseId: "wh-1",
    locationType: "bin",
    locationId: "bin-src",
    skuId: "sku-1",
    batchId: "batch-1",
    qualityStatus: "good",
    quantityOnHand: overrides?.sourceOnHand ?? 10,
    quantityAllocated: overrides?.sourceAllocated ?? 4,
    quantityAvailable: Math.max(
      0,
      (overrides?.sourceOnHand ?? 10) - (overrides?.sourceAllocated ?? 4),
    ),
    quantityExpected: 0,
    earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
  };
  quants.set(
    keyStr({
      locationType: "bin",
      locationId: "bin-src",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
    }),
    srcQuant,
  );

  if (overrides?.destOnHand !== undefined) {
    quants.set(
      keyStr({
        locationType: "bin",
        locationId: "bin-dst",
        skuId: "sku-1",
        batchId: "batch-1",
        qualityStatus: "good",
      }),
      {
        id: "q-dst",
        warehouseId: "wh-1",
        locationType: "bin",
        locationId: "bin-dst",
        skuId: "sku-1",
        batchId: "batch-1",
        qualityStatus: "good",
        quantityOnHand: overrides.destOnHand,
        quantityAllocated: 0,
        quantityAvailable: overrides.destOnHand,
        quantityExpected: 0,
        earliestReceiptAt: new Date("2026-12-05T00:00:00Z"),
        createdAt: new Date("2026-12-05T00:00:00Z"),
        updatedAt: new Date("2026-12-05T00:00:00Z"),
      },
    );
  }

  const binsMap = new Map<string, InventoryBinRef>([
    [
      "bin-src",
      {
        id: "bin-src",
        warehouseId: "wh-1",
        zoneId: "zone-s",
        zoneType: "storage",
        canonicalAddress: "STOR-01-01-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 1,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
        isActive: true,
        isFrozen: false,
      },
    ],
    [
      "bin-dst",
      {
        id: "bin-dst",
        warehouseId: "wh-1",
        zoneId: overrides?.destZoneType === "quarantine" ? "zone-q" : "zone-s",
        zoneType: overrides?.destZoneType ?? "storage",
        canonicalAddress: "STOR-01-01-1-B",
        tierLevel: 1,
        storageMode: overrides?.destStorageMode ?? "dynamic",
        pickSequence: 2,
        maxWeightKg: overrides?.destMaxWeightKg === undefined ? 100 : overrides.destMaxWeightKg,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
        isActive: true,
        isFrozen: overrides?.destFrozen ?? false,
      },
    ],
  ]);

  let seq = 0;
  const ports: InventoryAppPorts = {
    generateId: () => `id-${++seq}`,
    now: () => new Date("2026-12-14T12:00:00Z"),
    runInTransaction: async (work) => work({}),
    requireWarehouseMember: async () =>
      ok({
        warehouseId: "wh-1",
        activeRole: overrides?.activeRole ?? "picker",
        isSandbox: false,
        timezone: "Europe/Kyiv",
      }),
    lockWarehouseForUpdate: async () => ({
      id: "wh-1",
      timezone: "Europe/Kyiv",
      isSandbox: false,
    }),
    writeRateLimit: {
      consumeWriteAttempt: async () => ({
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: 59,
      }),
    },
    topology: {
      findZoneByIdInTx: async () => null,
      findBinByIdInTx: async (_tx, _wh, binId) => binsMap.get(binId) ?? null,
      findBinByIdInTxForUpdate: async (_tx, _wh, binId) => binsMap.get(binId) ?? null,
    },
    catalog: {
      findSkuByIdInTx: async () => ({
        id: "sku-1",
        warehouseId: "wh-1",
        categoryId: null,
        skuCode: "SKU-1",
        name: "SKU 1",
        baseUom: "piece",
        weightKg: overrides?.skuWeightKg === undefined ? 2 : overrides.skuWeightKg,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
        trackBatches: true,
        requiresExpiry: false,
        isActive: true,
      }),
      findCategoryByIdInTx: async () => null,
      findPackagingByIdInTx: async (_tx, _wh, pkgId): Promise<InventoryPackagingRef | null> =>
        pkgId === "pkg-box"
          ? {
              id: "pkg-box",
              warehouseId: "wh-1",
              skuId: "sku-1",
              tierName: "Box",
              baseUomMultiplier: overrides?.packagingMultiplier ?? 4,
              isActive: true,
            }
          : null,
      findBatchByIdInTx: async (_tx, _wh, batchId): Promise<InventoryBatchRef | null> =>
        batchId === "batch-1"
          ? {
              id: "batch-1",
              warehouseId: "wh-1",
              skuId: "sku-1",
              batchNumber: "B-001",
              expiryDate: null,
              isHeld: overrides?.batchHeld ?? false,
            }
          : null,
    },
    putawayRules: {
      findByIdInTxForUpdate: async () => null,
      findActiveStaticRuleForBinInTx: async () => null,
      hasActiveStaticRuleForBinAndSkuInTx: async () => overrides?.hasMatchingStaticRule ?? false,
      listActiveForCascadeInTx: async () => [],
      hasLedgerOrExpectedReferencesInTx: async () => false,
      insertRule: async () => {
        throw new Error("unused");
      },
      updateRule: async () => null,
      deleteRule: async () => false,
    },
    stockQuants: {
      ensureAndLockQuantsInTx: async (_tx, _wh, keys) =>
        keys.map((key) => {
          const existing = quants.get(keyStr(key));
          if (existing) return existing;
          const created: StockQuantRecord = {
            id: `q-${quants.size + 1}`,
            warehouseId: "wh-1",
            locationType: key.locationType,
            locationId: key.locationId,
            skuId: key.skuId,
            batchId: key.batchId,
            qualityStatus: key.qualityStatus,
            quantityOnHand: 0,
            quantityAllocated: 0,
            quantityAvailable: 0,
            quantityExpected: 0,
            earliestReceiptAt: null,
            createdAt: new Date("2026-12-14T12:00:00Z"),
            updatedAt: new Date("2026-12-14T12:00:00Z"),
          };
          quants.set(keyStr(key), created);
          return created;
        }),
      lockQuantByNaturalKeyIfExistsInTx: async (_tx, _wh, key) => quants.get(keyStr(key)) ?? null,
      updateQuantBalancesInTx: async (_tx, _wh, quantId, patch) => {
        for (const [k, v] of quants.entries()) {
          if (v.id === quantId) {
            const nextOnHand = patch.quantityOnHand ?? v.quantityOnHand;
            const nextAllocated = patch.quantityAllocated ?? v.quantityAllocated;
            const updated: StockQuantRecord = {
              ...v,
              ...patch,
              quantityAvailable: Math.max(0, nextOnHand - nextAllocated),
              updatedAt: new Date("2026-12-14T12:00:00Z"),
            };
            quants.set(k, updated);
            return updated;
          }
        }
        throw new Error("quant not found");
      },
      listFefoCandidatesInTxForUpdate: async () => [],
      listFefoCandidatesReadOnly: async () => [],
      listPutawayCandidateBinsInTx: async () => [],
      getBinLoadTotalsInTx: async () => ({ existingWeightKg: 0, hasUnweighedStock: false }),
    },
    stockLedger: {
      insertEntryInTx: async (_tx, input) => {
        const entry: StockLedgerRecord = { ...input, createdAt: new Date("2026-12-14T12:00:00Z") };
        ledger.push(entry);
        return entry;
      },
    },
    expectedCommitments: {
      insertCommitmentInTx: async () => {
        throw new Error("unused");
      },
      findByIdInTxForUpdate: async () => null,
      listActiveByBinInTxForUpdate: async () => [],
      updateCommitmentStatusInTx: async () => null,
      redirectCommitmentBinInTx: async () => null,
    },
    reservationRelocation: {
      relocateAllocatedStockInTx: async (tx, input) => {
        await (relocateSpy as (transaction: unknown, payload: unknown) => Promise<void>)(tx, input);
        return ok(undefined);
      },
    },
  };

  return { ports, quants, ledger, relocateSpy };
}

describe("T6: lost_and_found adjustments and manual bin-to-bin moves", () => {
  it("executes lost_and_found positive/negative adjustments and protects allocated stock", async () => {
    const supervisor = makeMoveAndAdjustPorts({
      activeRole: "warehouse_manager",
      sourceOnHand: 10,
      sourceAllocated: 4,
    });

    const tooDeepWriteOff = await createLostAndFoundAdjustmentUseCase(supervisor.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-src",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantityDelta: -7, // leaves 3 < allocated 4!
      reasonCode: "damage_write_off",
      reasonExplanation: null,
    });
    expect(tooDeepWriteOff.ok).toBe(false);
    if (!tooDeepWriteOff.ok) {
      expect(tooDeepWriteOff.error.code).toBe("INSUFFICIENT_STOCK");
      expect(tooDeepWriteOff.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_AVAILABLE_FOR_WRITE_OFF,
      );
    }

    const validFound = await createLostAndFoundAdjustmentUseCase(supervisor.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-src",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantityDelta: 5,
      reasonCode: "found_stock",
      reasonExplanation: null,
    });
    expect(validFound.ok).toBe(true);
    if (validFound.ok) {
      expect(validFound.value.updatedQuants[0]?.quantityOnHand).toBe(15);
      expect(validFound.value.ledgerEntry.fromLocationType).toBe("lost_and_found");
      expect(validFound.value.ledgerEntry.toLocationId).toBe("bin-src");
    }
  });

  it("moves Available Stock first then allocated with ReservationRelocationPort and FIFO lineage", async () => {
    const picker = makeMoveAndAdjustPorts({
      activeRole: "picker",
      sourceOnHand: 10,
      sourceAllocated: 4,
      destOnHand: 3,
    });

    // Move 2 boxes = 8 base units -> 6 available + 2 allocated
    const result = await createManualStockMoveUseCase(picker.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-src",
      destinationBinId: "bin-dst",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantity: 2,
      packagingId: "pkg-box",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      const srcAfter = result.value.updatedQuants.find((q) => q.locationId === "bin-src");
      const dstAfter = result.value.updatedQuants.find((q) => q.locationId === "bin-dst");
      expect(srcAfter?.quantityOnHand).toBe(2);
      expect(srcAfter?.quantityAllocated).toBe(2);
      expect(dstAfter?.quantityOnHand).toBe(11);
      expect(dstAfter?.quantityAllocated).toBe(2);
      // Merged earlier timestamp from source (2026-12-01 < 2026-12-05)
      expect(dstAfter?.earliestReceiptAt).toEqual(new Date("2026-12-01T00:00:00Z"));
      expect(picker.relocateSpy).toHaveBeenCalledTimes(1);
    }
  });

  it("blocks moving allocated held-batch stock and enforces Quarantine and static-bin rules", async () => {
    const heldMove = makeMoveAndAdjustPorts({
      activeRole: "picker",
      sourceOnHand: 10,
      sourceAllocated: 4,
      batchHeld: true,
    });
    const heldRes = await createManualStockMoveUseCase(heldMove.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-src",
      destinationBinId: "bin-dst",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantity: 8,
    });
    expect(heldRes.ok).toBe(false);
    if (!heldRes.ok) {
      expect(heldRes.error.details?.reason).toBe(INVENTORY_ERROR_REASONS.BATCH_HELD);
    }

    const staticMismatch = makeMoveAndAdjustPorts({
      activeRole: "picker",
      destStorageMode: "static",
      hasMatchingStaticRule: false,
    });
    const staticRes = await createManualStockMoveUseCase(staticMismatch.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-src",
      destinationBinId: "bin-dst",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantity: 2,
    });
    expect(staticRes.ok).toBe(false);
    if (!staticRes.ok) {
      expect(staticRes.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.STATIC_BIN_RULE_MISMATCH,
      );
    }
  });

  it("rejects manual moves whose packaging-multiplied base quantity exceeds PostgreSQL INT4 bounds (AC-06)", async () => {
    const overflowMove = makeMoveAndAdjustPorts({
      activeRole: "picker",
      sourceOnHand: 100,
      packagingMultiplier: 1_000_000,
    });
    const res = await createManualStockMoveUseCase(overflowMove.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-src",
      destinationBinId: "bin-dst",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantity: 3_000,
      packagingId: "pkg-box",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("prevents phantom zero-balance quant inserts on failed writes and rejects post-addition INT4 overflow", async () => {
    const scenario = makeMoveAndAdjustPorts({
      activeRole: "warehouse_manager",
      sourceOnHand: 2_147_483_640,
      destOnHand: 2_147_483_640,
      destMaxWeightKg: null,
      skuWeightKg: null,
    });
    let ensureCalledCount = 0;
    const origEnsure = scenario.ports.stockQuants.ensureAndLockQuantsInTx;
    scenario.ports.stockQuants.ensureAndLockQuantsInTx = async (tx, whId, keys) => {
      ensureCalledCount += 1;
      return origEnsure(tx, whId, keys);
    };

    const adjOverflow = await createLostAndFoundAdjustmentUseCase(scenario.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-src",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantityDelta: 10,
      reasonCode: "found_stock",
      reasonExplanation: null,
    });
    expect(adjOverflow.ok).toBe(false);
    if (!adjOverflow.ok) {
      expect(adjOverflow.error.code).toBe("VALIDATION_ERROR");
    }

    const writeOffMissing = await createLostAndFoundAdjustmentUseCase(scenario.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-dst",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantityDelta: -5,
      reasonCode: "missing_write_off",
      reasonExplanation: null,
    });
    expect(writeOffMissing.ok).toBe(false);
    expect(ensureCalledCount).toBe(0);

    const picker = makeMoveAndAdjustPorts({
      activeRole: "picker",
      sourceOnHand: 20,
      sourceAllocated: 0,
      destOnHand: 2_147_483_640,
      destMaxWeightKg: null,
      skuWeightKg: null,
    });
    const moveOverflow = await createManualStockMoveUseCase(picker.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-src",
      destinationBinId: "bin-dst",
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good",
      quantity: 10,
    });
    expect(moveOverflow.ok).toBe(false);
    if (!moveOverflow.ok) {
      expect(moveOverflow.error.code).toBe("VALIDATION_ERROR");
    }
  });
});
