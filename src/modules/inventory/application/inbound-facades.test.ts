import { describe, expect, it } from "vitest";
import { RATE_LIMIT_POLICIES } from "@/modules/auth";
import { INVENTORY_ERROR_REASONS, type QualityStatus } from "../domain";
import {
  convertQualityStatusInTx,
  createExpectedCommitmentForBinInTx,
  hasNonEmptyVirtualCartInTx,
  returnToSupplierInTx,
  writeOffToLostAndFoundInTx,
} from "./inbound-facade-use-cases";
import { createManualStockMoveUseCase } from "./manual-move-use-cases";
import type {
  ExpectedCommitmentRecord,
  InventoryAppPorts,
  InventoryBinRef,
  InventorySkuRef,
  StockLedgerRecord,
  StockQuantRecord,
} from "./ports";
import { postVirtualLocationTransferInTx } from "./virtual-posting-use-cases";

function makeBin(overrides: Partial<InventoryBinRef> = {}): InventoryBinRef {
  return {
    id: "bin-1",
    warehouseId: "wh-1",
    zoneId: "zone-1",
    zoneType: "storage",
    canonicalAddress: "A-01-01",
    storageMode: "dynamic",
    tierLevel: 1,
    pickSequence: 1,
    isActive: true,
    isFrozen: false,
    maxWeightKg: 1000,
    maxLengthCm: null,
    maxWidthCm: null,
    maxHeightCm: null,
    ...overrides,
  };
}

function makeSku(overrides: Partial<InventorySkuRef> = {}): InventorySkuRef {
  return {
    id: "sku-1",
    warehouseId: "wh-1",
    skuCode: "SKU-001",
    name: "Test SKU",
    baseUom: "pcs",
    categoryId: "cat-1",
    isActive: true,
    trackBatches: false,
    requiresExpiry: false,
    weightKg: 2,
    lengthCm: null,
    widthCm: null,
    heightCm: null,
    ...overrides,
  };
}

function makeQuant(overrides: Partial<StockQuantRecord> = {}): StockQuantRecord {
  return {
    id: "quant-1",
    warehouseId: "wh-1",
    locationType: "bin",
    locationId: "bin-1",
    skuId: "sku-1",
    batchId: null,
    qualityStatus: "good",
    quantityOnHand: 10,
    quantityAllocated: 0,
    quantityAvailable: 10,
    quantityExpected: 0,
    earliestReceiptAt: new Date("2026-12-01T00:00:00.000Z"),
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    ...overrides,
  };
}

function createStubPorts(
  overrides: {
    bins?: Record<string, InventoryBinRef>;
    sku?: InventorySkuRef;
    batch?: {
      id: string;
      warehouseId: string;
      skuId: string;
      batchNumber: string;
      expiryDate: string | null;
      isHeld: boolean;
    } | null;
    quants?: StockQuantRecord[];
    commitment?: ExpectedCommitmentRecord | null;
    hasStaticRule?: boolean;
    stagedPutawayQuantity?: number;
    hasCart?: boolean;
  } = {},
): {
  ports: InventoryAppPorts;
  updatedQuants: Array<{ quantId: string; quantityOnHand: number; quantityExpected: number }>;
  insertedCommitments: Array<{ binId: string; quantity: number }>;
  consumedCommitments: Array<{ id: string; status: string }>;
  insertedLedger: Array<{
    movementKind: string;
    reasonCode: string | null;
    sourceQualityStatus: QualityStatus | null;
  }>;
} {
  let idCounter = 1;
  const updatedQuants: Array<{
    quantId: string;
    quantityOnHand: number;
    quantityExpected: number;
  }> = [];
  const insertedCommitments: Array<{ binId: string; quantity: number }> = [];
  const consumedCommitments: Array<{ id: string; status: string }> = [];
  const insertedLedger: Array<{
    movementKind: string;
    reasonCode: string | null;
    sourceQualityStatus: QualityStatus | null;
  }> = [];
  const bins = overrides.bins ?? { "bin-1": makeBin() };
  const sku = overrides.sku ?? makeSku();
  const quants = [...(overrides.quants ?? [])];

  const ports = {
    generateId: () => `gen-${idCounter++}`,
    now: () => new Date("2026-12-15T12:00:00.000Z"),
    runInTransaction: async <T>(work: (tx: unknown) => Promise<T>) => work({}),
    requireWarehouseMember: async () => ({
      ok: true as const,
      value: {
        userId: "user-1",
        warehouseId: "wh-1",
        activeRole: "picker" as const,
        roles: ["picker" as const],
      },
    }),
    lockWarehouseForUpdate: async () => ({ id: "wh-1", timezone: "UTC", isSandbox: false }),
    writeRateLimit: {
      consumeWriteAttempt: async () => ({
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: 59,
      }),
    },
    topology: {
      findZoneByIdInTx: async () => null,
      findBinByIdInTx: async (_tx: unknown, _wh: string, binId: string) => bins[binId] ?? null,
      findBinByIdInTxForUpdate: async (_tx: unknown, _wh: string, binId: string) =>
        bins[binId] ?? null,
    },
    catalog: {
      findSkuByIdInTx: async () => sku,
      findCategoryByIdInTx: async () => null,
      findPackagingByIdInTx: async () => null,
      findBatchByIdInTx: async () => overrides.batch ?? null,
    },
    putawayRules: {
      hasActiveStaticRuleForBinAndSkuInTx: async () => overrides.hasStaticRule ?? false,
      hasActiveStaticRuleForBinInTx: async () => false,
      findByIdInTxForUpdate: async () => null,
      listActiveForCascadeInTx: async () => [],
      hasLedgerOrExpectedReferencesInTx: async () => false,
      insertRule: async () => {
        throw new Error("not used");
      },
      updateRule: async () => null,
      deleteRule: async () => false,
    },
    stockQuants: {
      ensureAndLockQuantsInTx: async (
        _tx: unknown,
        _wh: string,
        keys: readonly {
          locationType: "bin" | "cart_user";
          locationId: string;
          skuId: string;
          batchId: string | null;
          qualityStatus: QualityStatus;
        }[],
      ) => {
        return keys.map((key) => {
          const existing = quants.find(
            (q) =>
              q.locationType === key.locationType &&
              q.locationId === key.locationId &&
              q.skuId === key.skuId &&
              q.batchId === key.batchId &&
              q.qualityStatus === key.qualityStatus,
          );
          if (existing) {
            return existing;
          }
          const created = makeQuant({
            id: `quant-${quants.length + 1}`,
            locationType: key.locationType,
            locationId: key.locationId,
            skuId: key.skuId,
            batchId: key.batchId,
            qualityStatus: key.qualityStatus,
            quantityOnHand: 0,
            quantityExpected: 0,
          });
          quants.push(created);
          return created;
        });
      },
      lockQuantByNaturalKeyIfExistsInTx: async (
        _tx: unknown,
        _wh: string,
        key: {
          locationType: "bin" | "cart_user";
          locationId: string;
          skuId: string;
          batchId: string | null;
          qualityStatus: QualityStatus;
        },
      ) =>
        quants.find(
          (q) =>
            q.locationType === key.locationType &&
            q.locationId === key.locationId &&
            q.skuId === key.skuId &&
            q.batchId === key.batchId &&
            q.qualityStatus === key.qualityStatus,
        ) ?? null,
      updateQuantBalancesInTx: async (
        _tx: unknown,
        _wh: string,
        quantId: string,
        patch: {
          quantityOnHand: number;
          quantityAllocated: number;
          quantityExpected: number;
          earliestReceiptAt: Date | null;
        },
      ) => {
        updatedQuants.push({
          quantId,
          quantityOnHand: patch.quantityOnHand,
          quantityExpected: patch.quantityExpected,
        });
        const idx = quants.findIndex((q) => q.id === quantId);
        const existing = quants[idx] ?? makeQuant({ id: quantId });
        const next: StockQuantRecord = { ...existing, ...patch };
        if (idx >= 0) {
          quants[idx] = next;
        }
        return next;
      },
      listFefoCandidatesInTxForUpdate: async () => [],
      listFefoCandidatesReadOnly: async () => [],
      listPutawayCandidateBinsInTx: async () => [],
      getBinLoadTotalsInTx: async () => ({ existingWeightKg: 0, hasUnweighedStock: false }),
      hasNonEmptyCartInTx: async () => overrides.hasCart ?? false,
    },
    expectedCommitments: {
      insertCommitmentInTx: async (
        _tx: unknown,
        input: {
          id: string;
          warehouseId: string;
          binId: string;
          skuId: string;
          batchId: string | null;
          qualityStatus: QualityStatus;
          quantity: number;
          putawayRuleId: string | null;
          sourceReference: string;
          createdByUserId: string;
        },
      ) => {
        insertedCommitments.push({ binId: input.binId, quantity: input.quantity });
        return {
          ...input,
          status: "active" as const,
          isUnplaced: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      },
      findByIdInTxForUpdate: async () => overrides.commitment ?? null,
      listActiveByBinInTxForUpdate: async () => [],
      updateCommitmentStatusInTx: async (_tx: unknown, _wh: string, id: string, status: string) => {
        consumedCommitments.push({ id, status });
        return null;
      },
      redirectCommitmentBinInTx: async () => null,
    },
    stockLedger: {
      insertEntryInTx: async (
        _tx: unknown,
        entry: Omit<StockLedgerRecord, "createdAt"> & {
          sourceQualityStatus?: QualityStatus | null;
        },
      ) => {
        insertedLedger.push({
          movementKind: entry.movementKind,
          reasonCode: entry.reasonCode,
          sourceQualityStatus: entry.sourceQualityStatus ?? null,
        });
        return { ...entry, createdAt: new Date() };
      },
    },
    stagedPutawayGuard: {
      getStagedPutawayQuantityInTx: async () => overrides.stagedPutawayQuantity ?? 0,
    },
  } as unknown as InventoryAppPorts;

  return { ports, updatedQuants, insertedCommitments, consumedCommitments, insertedLedger };
}

describe("RF1: cross-module facade extensions, putback commitments & staged guard", () => {
  it("registers inbound_tasks_write rate-limit scope at <= 60 attempts per 60s", () => {
    expect(RATE_LIMIT_POLICIES.inbound_tasks_write).toEqual({
      scope: "inbound_tasks_write",
      maxAttempts: 60,
      windowSeconds: 60,
    });
  });

  it("convertQualityStatusInTx converts quarantine stock to good and blocks held/expired/non-quarantine/insufficient", async () => {
    const qBin = makeBin({ id: "bin-q", zoneType: "quarantine", canonicalAddress: "Q-01" });
    const { ports, insertedLedger } = createStubPorts({
      bins: { "bin-q": qBin },
      quants: [
        makeQuant({
          id: "q-src",
          locationId: "bin-q",
          qualityStatus: "quarantine",
          quantityOnHand: 8,
        }),
      ],
    });
    const happy = await convertQualityStatusInTx(ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-q",
      skuId: "sku-1",
      batchId: null,
      sourceQualityStatus: "quarantine",
      quantity: 5,
      reasonCode: "quarantine_release_to_good",
      reasonExplanation: null,
    });
    expect(happy.ok).toBe(true);
    expect(insertedLedger[0]?.movementKind).toBe("quality_conversion");
    expect(insertedLedger[0]?.sourceQualityStatus).toBe("quarantine");

    const heldPorts = createStubPorts({
      bins: { "bin-q": qBin },
      sku: makeSku({ trackBatches: true }),
      batch: {
        id: "b-1",
        warehouseId: "wh-1",
        skuId: "sku-1",
        batchNumber: "B1",
        expiryDate: null,
        isHeld: true,
      },
    }).ports;
    const heldRes = await convertQualityStatusInTx(heldPorts, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-q",
      skuId: "sku-1",
      batchId: "b-1",
      sourceQualityStatus: "quarantine",
      quantity: 1,
      reasonCode: "quarantine_release_to_good",
      reasonExplanation: null,
    });
    expect(heldRes.ok).toBe(false);
    if (!heldRes.ok) expect(heldRes.error.details?.reason).toBe(INVENTORY_ERROR_REASONS.BATCH_HELD);

    const expiredPorts = createStubPorts({
      bins: { "bin-q": qBin },
      sku: makeSku({ trackBatches: true, requiresExpiry: true }),
      batch: {
        id: "b-2",
        warehouseId: "wh-1",
        skuId: "sku-1",
        batchNumber: "B2",
        expiryDate: "2020-01-01",
        isHeld: false,
      },
    }).ports;
    const expiredRes = await convertQualityStatusInTx(expiredPorts, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-q",
      skuId: "sku-1",
      batchId: "b-2",
      sourceQualityStatus: "quarantine",
      quantity: 1,
      reasonCode: "quarantine_release_to_good",
      reasonExplanation: null,
    });
    expect(expiredRes.ok).toBe(false);

    const nonQPorts = createStubPorts({
      bins: { "bin-s": makeBin({ id: "bin-s", zoneType: "storage" }) },
    }).ports;
    const nonQRes = await convertQualityStatusInTx(nonQPorts, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-s",
      skuId: "sku-1",
      batchId: null,
      sourceQualityStatus: "defect",
      quantity: 1,
      reasonCode: "quarantine_release_to_good",
      reasonExplanation: null,
    });
    expect(nonQRes.ok).toBe(false);
    if (!nonQRes.ok)
      expect(nonQRes.error.details?.reason).toBe(INVENTORY_ERROR_REASONS.QUARANTINE_ZONE_REQUIRED);

    const insuffPorts = createStubPorts({
      bins: { "bin-q": qBin },
      quants: [
        makeQuant({ id: "q-low", locationId: "bin-q", qualityStatus: "defect", quantityOnHand: 2 }),
      ],
    }).ports;
    const insuffRes = await convertQualityStatusInTx(insuffPorts, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-q",
      skuId: "sku-1",
      batchId: null,
      sourceQualityStatus: "defect",
      quantity: 5,
      reasonCode: "quarantine_release_to_good",
      reasonExplanation: null,
    });
    expect(insuffRes.ok).toBe(false);
    if (!insuffRes.ok) expect(insuffRes.error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("executes returnToSupplierInTx, writeOffToLostAndFoundInTx, and hasNonEmptyVirtualCartInTx", async () => {
    const qBin = makeBin({ id: "bin-q", zoneType: "quarantine" });
    const { ports, insertedLedger } = createStubPorts({
      bins: { "bin-q": qBin },
      quants: [
        makeQuant({ id: "q-1", locationId: "bin-q", qualityStatus: "defect", quantityOnHand: 10 }),
      ],
      hasCart: true,
    });
    const ret = await returnToSupplierInTx(ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-q",
      skuId: "sku-1",
      batchId: null,
      sourceQualityStatus: "defect",
      quantity: 3,
      reasonCode: "quarantine_return_to_supplier",
      reasonExplanation: null,
    });
    expect(ret.ok).toBe(true);
    const scrap = await writeOffToLostAndFoundInTx(ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-q",
      skuId: "sku-1",
      batchId: null,
      sourceQualityStatus: "defect",
      quantity: 4,
      reasonCode: "quarantine_scrap",
      reasonExplanation: null,
    });
    expect(scrap.ok).toBe(true);
    expect(insertedLedger.map((entry) => entry.movementKind)).toEqual(["dispatch", "adjustment"]);
    await expect(hasNonEmptyVirtualCartInTx(ports, {}, "wh-1", "user-1")).resolves.toBe(true);
  });

  it("postVirtualLocationTransferInTx putback consumes expectedCommitmentId, decrements quantityExpected, checks static/storage, and records reasonCode", async () => {
    const storageBin = makeBin({ id: "bin-s", zoneType: "storage", storageMode: "static" });
    const commitment: ExpectedCommitmentRecord = {
      id: "comm-1",
      warehouseId: "wh-1",
      binId: "bin-s",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: "rule-1",
      sourceReference: "task:t-1",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const { ports, consumedCommitments, updatedQuants, insertedLedger } = createStubPorts({
      bins: { "bin-s": storageBin },
      commitment,
      hasStaticRule: true,
      quants: [
        makeQuant({
          id: "q-cart",
          locationType: "cart_user",
          locationId: "user-1",
          quantityOnHand: 5,
        }),
        makeQuant({
          id: "q-bin",
          locationType: "bin",
          locationId: "bin-s",
          quantityOnHand: 2,
          quantityExpected: 5,
        }),
      ],
    });

    const result = await postVirtualLocationTransferInTx(ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "putback",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      fromLocationType: "cart_user",
      fromLocationId: "user-1",
      toLocationType: "bin",
      toLocationId: "bin-s",
      expectedCommitmentId: "comm-1",
      enforceStorageZone: true,
      reasonCode: "putaway_reclaim",
      reasonExplanation: null,
    });
    expect(result.ok).toBe(true);
    expect(consumedCommitments).toEqual([{ id: "comm-1", status: "consumed" }]);
    expect(updatedQuants.find((q) => q.quantId === "q-bin")?.quantityExpected).toBe(0);
    expect(insertedLedger[0]?.reasonCode).toBe("putaway_reclaim");
  });

  it("createExpectedCommitmentForBinInTx locks bin, checks static/storage, inserts commitment, and increments quantityExpected", async () => {
    const storageBin = makeBin({ id: "bin-s", zoneType: "storage", storageMode: "dynamic" });
    const { ports, insertedCommitments, updatedQuants } = createStubPorts({
      bins: { "bin-s": storageBin },
      quants: [
        makeQuant({ id: "q-bin", locationId: "bin-s", quantityOnHand: 1, quantityExpected: 2 }),
      ],
    });
    const res = await createExpectedCommitmentForBinInTx(ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      binId: "bin-s",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 4,
      putawayRuleId: null,
      sourceReference: "putaway_task:t-1",
    });
    expect(res.ok).toBe(true);
    expect(insertedCommitments).toEqual([{ binId: "bin-s", quantity: 4 }]);
    expect(updatedQuants.find((q) => q.quantId === "q-bin")?.quantityExpected).toBe(6);
  });

  it("createManualStockMoveUseCase applies stagedPutawayGuard only to good stock", async () => {
    const qBin = makeBin({ id: "bin-q", zoneType: "quarantine" });
    const qBin2 = makeBin({ id: "bin-q2", zoneType: "quarantine", canonicalAddress: "Q-02" });
    const sBin = makeBin({ id: "bin-s", zoneType: "storage" });
    const baseInput = {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      sourceBinId: "bin-q",
      destinationBinId: "bin-s",
      skuId: "sku-1",
      batchId: null,
      quantity: 5,
      packagingId: null,
      operationReference: null,
    };

    const goodPorts = createStubPorts({
      bins: { "bin-q": qBin, "bin-s": sBin },
      stagedPutawayQuantity: 4,
      quants: [
        makeQuant({ id: "q-good", locationId: "bin-q", qualityStatus: "good", quantityOnHand: 6 }),
      ],
    }).ports;
    const goodRes = await createManualStockMoveUseCase(goodPorts, {
      ...baseInput,
      qualityStatus: "good",
    });
    expect(goodRes.ok).toBe(false);
    if (!goodRes.ok) {
      expect(goodRes.error.details?.reason).toBe(INVENTORY_ERROR_REASONS.STAGED_PUTAWAY_PROTECTED);
    }

    const defectPorts = createStubPorts({
      bins: { "bin-q": qBin, "bin-q2": qBin2 },
      stagedPutawayQuantity: 4,
      quants: [
        makeQuant({ id: "q-def", locationId: "bin-q", qualityStatus: "defect", quantityOnHand: 6 }),
      ],
    }).ports;
    const defectRes = await createManualStockMoveUseCase(defectPorts, {
      ...baseInput,
      destinationBinId: "bin-q2",
      qualityStatus: "defect",
    });
    expect(defectRes.ok).toBe(true);
  });
});
