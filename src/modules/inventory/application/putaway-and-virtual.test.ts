import { describe, expect, it } from "vitest";
import { ok } from "@/shared/errors";
import {
  INVENTORY_ERROR_REASONS,
  type PutawayCandidateBin,
  type StockQuantLockKey,
} from "../domain";
import type {
  ExpectedCommitmentRecord,
  InventoryAppPorts,
  InventoryBinRef,
  StockLedgerRecord,
  StockQuantRecord,
} from "./ports";
import {
  redirectExpectedOnSoftFreezeInTx,
  releaseExpectedCommitmentInTx,
  suggestAndCommitPutawayInTx,
} from "./putaway-expected-use-cases";
import { postVirtualLocationTransferUseCase } from "./virtual-posting-use-cases";

function makePutawayAndVirtualPorts(overrides?: { activeRole?: string; hasFallbackBin?: boolean }) {
  const quants = new Map<string, StockQuantRecord>();
  const commitments = new Map<string, ExpectedCommitmentRecord>();
  const ledger: StockLedgerRecord[] = [];

  const keyStr = (k: StockQuantLockKey) =>
    `${k.locationType}:${k.locationId}:${k.skuId}:${k.batchId ?? "null"}:${k.qualityStatus}`;

  const candidateBins: PutawayCandidateBin[] = [
    {
      id: "bin-1",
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
      existingWeightKg: 0,
      existingSkuIds: [],
      existingBatchIds: [],
    },
  ];
  if (overrides?.hasFallbackBin !== false) {
    candidateBins.push({
      id: "bin-2",
      zoneId: "zone-s",
      zoneType: "storage",
      canonicalAddress: "STOR-01-01-1-B",
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: 2,
      maxWeightKg: 100,
      maxLengthCm: 100,
      maxWidthCm: 100,
      maxHeightCm: 100,
      isActive: true,
      isFrozen: false,
      existingWeightKg: 0,
      existingSkuIds: [],
      existingBatchIds: [],
    });
  }

  const binRefs = new Map<string, InventoryBinRef>(
    candidateBins.map((b) => [
      b.id,
      {
        ...b,
        warehouseId: "wh-1",
      },
    ]),
  );

  const lockedBinIds: string[] = [];
  const ensureLockCalls: number[] = [];
  let seq = 0;
  const ports: InventoryAppPorts = {
    generateId: () => `id-${++seq}`,
    now: () => new Date("2026-12-14T12:00:00Z"),
    runInTransaction: async (work) => work({}),
    requireWarehouseMember: async () =>
      ok({
        warehouseId: "wh-1",
        activeRole: overrides?.activeRole ?? "receiver",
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
      findBinByIdInTx: async (_tx, _wh, binId) => binRefs.get(binId) ?? null,
      findBinByIdInTxForUpdate: async (_tx, _wh, binId) => {
        lockedBinIds.push(binId);
        return binRefs.get(binId) ?? null;
      },
    },
    catalog: {
      findSkuByIdInTx: async () => ({
        id: "sku-1",
        warehouseId: "wh-1",
        categoryId: null,
        skuCode: "SKU-1",
        name: "SKU 1",
        baseUom: "piece",
        weightKg: 2,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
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
        throw new Error("unused");
      },
      updateRule: async () => null,
      deleteRule: async () => false,
    },
    stockQuants: {
      ensureAndLockQuantsInTx: async (_tx, _wh, keys) => {
        ensureLockCalls.push(keys.length);
        return keys.map((key) => {
          const k = keyStr(key);
          const existing = quants.get(k);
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
          quants.set(k, created);
          return created;
        });
      },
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
            };
            quants.set(k, updated);
            return updated;
          }
        }
        throw new Error("missing quant");
      },
      listFefoCandidatesInTxForUpdate: async () => [],
      listFefoCandidatesReadOnly: async () => [],
      listPutawayCandidateBinsInTx: async () => candidateBins.filter((b) => !b.isFrozen),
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
      insertCommitmentInTx: async (_tx, input) => {
        const rec: ExpectedCommitmentRecord = {
          ...input,
          status: "active",
          isUnplaced: false,
          createdAt: new Date("2026-12-14T12:00:00Z"),
          updatedAt: new Date("2026-12-14T12:00:00Z"),
        };
        commitments.set(rec.id, rec);
        return rec;
      },
      findByIdInTxForUpdate: async (_tx, _wh, id) => commitments.get(id) ?? null,
      listActiveByBinInTxForUpdate: async (_tx, _wh, binId) =>
        [...commitments.values()].filter((c) => c.binId === binId && c.status === "active"),
      updateCommitmentStatusInTx: async (_tx, _wh, id, status, isUnplaced = false) => {
        const current = commitments.get(id);
        if (!current) return null;
        const updated: ExpectedCommitmentRecord = {
          ...current,
          status,
          isUnplaced: status === "active" ? isUnplaced : false,
        };
        commitments.set(id, updated);
        return updated;
      },
      redirectCommitmentBinInTx: async (_tx, _wh, id, patch) => {
        const current = commitments.get(id);
        if (!current) return null;
        const updated: ExpectedCommitmentRecord = {
          ...current,
          binId: patch.binId,
          putawayRuleId: patch.putawayRuleId,
          isUnplaced: patch.isUnplaced,
        };
        commitments.set(id, updated);
        return updated;
      },
    },
    reservationRelocation: {
      relocateAllocatedStockInTx: async () => ({ ok: true, value: undefined }),
    },
  };

  return {
    ports,
    quants,
    commitments,
    ledger,
    candidateBins,
    binRefs,
    lockedBinIds,
    ensureLockCalls,
  };
}

describe("T8: putaway commitment, soft freeze redirect, and virtual postings", () => {
  it("commits expected stock, redirects atomically on Soft Freeze, and flags is_unplaced when no bin fits", async () => {
    const withFallback = makePutawayAndVirtualPorts({ hasFallbackBin: true });
    const suggested = await suggestAndCommitPutawayInTx(withFallback.ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      commitExpected: true,
      sourceReference: "ASN-001",
    });
    expect(suggested.ok).toBe(true);
    if (suggested.ok && suggested.value.expectedCommitmentId) {
      expect(suggested.value.targetBinId).toBe("bin-1");
      // Freeze bin-1 -> redirect to bin-2
      const firstBin = withFallback.candidateBins[0];
      if (firstBin) {
        (firstBin as { isFrozen: boolean }).isFrozen = true;
      }
      const redirectRes = await redirectExpectedOnSoftFreezeInTx(withFallback.ports, {
        transaction: {},
        warehouseId: "wh-1",
        frozenBinId: "bin-1",
        actorUserId: "user-1",
      });
      expect(redirectRes.ok).toBe(true);
      if (redirectRes.ok) {
        expect(redirectRes.value.redirectedCount).toBe(1);
        expect(redirectRes.value.unplacedCount).toBe(0);
      }
      const updated = withFallback.commitments.get(suggested.value.expectedCommitmentId);
      expect(updated?.binId).toBe("bin-2");
      expect(updated?.isUnplaced).toBe(false);
    }

    // No fallback bin -> is_unplaced = true
    const noFallback = makePutawayAndVirtualPorts({ hasFallbackBin: false });
    const s2 = await suggestAndCommitPutawayInTx(noFallback.ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      commitExpected: true,
      sourceReference: "ASN-002",
    });
    expect(s2.ok).toBe(true);
    if (s2.ok && s2.value.expectedCommitmentId) {
      const firstBin = noFallback.candidateBins[0];
      if (firstBin) {
        (firstBin as { isFrozen: boolean }).isFrozen = true;
      }
      const r2 = await redirectExpectedOnSoftFreezeInTx(noFallback.ports, {
        transaction: {},
        warehouseId: "wh-1",
        frozenBinId: "bin-1",
        actorUserId: "user-1",
      });
      expect(r2.ok).toBe(true);
      if (r2.ok) {
        expect(r2.value.unplacedCount).toBe(1);
      }
      expect(noFallback.commitments.get(s2.value.expectedCommitmentId)?.isUnplaced).toBe(true);

      // Release cleans up expected balance
      const rel = await releaseExpectedCommitmentInTx(noFallback.ports, {
        transaction: {},
        warehouseId: "wh-1",
        commitmentId: s2.value.expectedCommitmentId,
      });
      expect(rel.ok).toBe(true);
      expect(noFallback.commitments.get(s2.value.expectedCommitmentId)?.status).toBe("released");
    }
  });

  it("executes virtual transfers (receipt -> pick -> dispatch) with role enforcement and cart bounds", async () => {
    const receiptPorts = makePutawayAndVirtualPorts({ activeRole: "receiver" });
    const receiptRes = await postVirtualLocationTransferUseCase(receiptPorts.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "receipt",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 10,
      fromLocationType: "external_supplier",
      fromLocationId: null,
      toLocationType: "bin",
      toLocationId: "bin-1",
      operationReference: "ASN-100",
    });
    expect(receiptRes.ok).toBe(true);
    expect(receiptPorts.ledger[0]?.fromLocationType).toBe("external_supplier");

    // Wrong role on dispatch (receiver cannot dispatch)
    const deniedDispatch = await postVirtualLocationTransferUseCase(receiptPorts.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "dispatch",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 1,
      fromLocationType: "cart_user",
      fromLocationId: "user-1",
      toLocationType: "shipped",
      toLocationId: null,
      operationReference: "ORD-1",
    });
    expect(deniedDispatch.ok).toBe(false);
    if (!deniedDispatch.ok) {
      expect(deniedDispatch.error.code).toBe("FORBIDDEN");
    }

    // Picker picks 4 units from bin-1 -> cart_user user-1, then loader dispatches 5 -> INSUFFICIENT_STOCK
    const loaderOrPickerPorts = makePutawayAndVirtualPorts({ activeRole: "picker" });
    // Seed bin-1 quant via receipt as receiver or directly
    loaderOrPickerPorts.quants.set("bin:bin-1:sku-1:null:good", {
      id: "q-seed",
      warehouseId: "wh-1",
      locationType: "bin",
      locationId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantityOnHand: 8,
      quantityAllocated: 0,
      quantityAvailable: 8,
      quantityExpected: 0,
      earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
      createdAt: new Date("2026-12-01T00:00:00Z"),
      updatedAt: new Date("2026-12-01T00:00:00Z"),
    });

    const pickRes = await postVirtualLocationTransferUseCase(loaderOrPickerPorts.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "pick",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 4,
      fromLocationType: "bin",
      fromLocationId: "bin-1",
      toLocationType: "cart_user",
      toLocationId: "user-1",
      operationReference: "PICK-1",
    });
    expect(pickRes.ok).toBe(true);
    expect(loaderOrPickerPorts.quants.get("cart_user:user-1:sku-1:null:good")?.quantityOnHand).toBe(
      4,
    );

    // Loader attempts dispatch of 5 (> 4 in cart) -> INSUFFICIENT_STOCK
    const loaderPorts: InventoryAppPorts = {
      ...loaderOrPickerPorts.ports,
      requireWarehouseMember: async () =>
        ok({
          warehouseId: "wh-1",
          activeRole: "loader",
          isSandbox: false,
          timezone: "Europe/Kyiv",
        }),
    };
    const overDispatch = await postVirtualLocationTransferUseCase(loaderPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "dispatch",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      fromLocationType: "cart_user",
      fromLocationId: "user-1",
      toLocationType: "shipped",
      toLocationId: null,
      operationReference: "SHIP-1",
    });
    expect(overDispatch.ok).toBe(false);
    if (!overDispatch.ok) {
      expect(overDispatch.error.code).toBe("INSUFFICIENT_STOCK");
      expect(overDispatch.error.details?.reason).toBe(INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND);
    }
  });

  it("locks target bin FOR UPDATE and retries when post-lock bin state or load becomes ineligible (AC-09)", async () => {
    const scenario = makePutawayAndVirtualPorts({ hasFallbackBin: true });
    let bin1LockChecks = 0;
    const baseFindBinForUpdate = scenario.ports.topology.findBinByIdInTxForUpdate;
    scenario.ports.topology.findBinByIdInTxForUpdate = async (tx, wh, binId) => {
      const bin = await baseFindBinForUpdate(tx, wh, binId);
      if (binId === "bin-1" && bin) {
        bin1LockChecks += 1;
        return { ...bin, isFrozen: true };
      }
      return bin;
    };

    const result = await suggestAndCommitPutawayInTx(scenario.ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      commitExpected: true,
      sourceReference: "ASN-RETRY",
    });

    expect(bin1LockChecks).toBe(1);
    expect(scenario.lockedBinIds).toEqual(["bin-1", "bin-2"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.targetBinId).toBe("bin-2");
    }
  });

  it("locks fallback bins in ascending order and all stock_quants in one canonical call during Soft Freeze redirect (AC-09, AC-12)", async () => {
    const scenario = makePutawayAndVirtualPorts({ hasFallbackBin: false });
    const binA: PutawayCandidateBin = {
      id: "bin-a",
      zoneId: "zone-s",
      zoneType: "storage",
      canonicalAddress: "STOR-01-01-1-B",
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: 2,
      maxWeightKg: 10,
      maxLengthCm: 100,
      maxWidthCm: 100,
      maxHeightCm: 100,
      isActive: true,
      isFrozen: false,
      existingWeightKg: 0,
      existingSkuIds: [],
      existingBatchIds: [],
    };
    const binZ: PutawayCandidateBin = {
      ...binA,
      id: "bin-z",
      canonicalAddress: "STOR-01-01-1-C",
      pickSequence: 3,
    };
    scenario.candidateBins.push(binZ, binA);
    scenario.binRefs.set("bin-a", { ...binA, warehouseId: "wh-1" });
    scenario.binRefs.set("bin-z", { ...binZ, warehouseId: "wh-1" });

    // Seed two 5-unit commitments on bin-1; bin-a holds 1 (maxWeight 10 => fits 1 commitment of 5*2kg=10? wait 10kg fits only 1)
    scenario.commitments.set("comm-1", {
      id: "comm-1",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: null,
      sourceReference: "ASN-1",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    scenario.commitments.set("comm-2", {
      id: "comm-2",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: null,
      sourceReference: "ASN-2",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });

    scenario.ensureLockCalls.length = 0;
    scenario.lockedBinIds.length = 0;

    const redirectRes = await redirectExpectedOnSoftFreezeInTx(scenario.ports, {
      transaction: {},
      warehouseId: "wh-1",
      frozenBinId: "bin-1",
      actorUserId: "user-1",
    });

    expect(redirectRes.ok).toBe(true);
    expect(scenario.lockedBinIds).toEqual(["bin-a", "bin-z"]);
    expect(scenario.ensureLockCalls).toHaveLength(1);
  });

  it("rejects mismatched receipt commitment fields and decrements commitment.binId expected stock on alternate-bin receipt (AC-13)", async () => {
    const scenario = makePutawayAndVirtualPorts({ activeRole: "receiver", hasFallbackBin: true });
    scenario.commitments.set("comm-1", {
      id: "comm-1",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: null,
      sourceReference: "ASN-1",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    scenario.quants.set("bin:bin-1:sku-1:null:good", {
      id: "q-bin1",
      warehouseId: "wh-1",
      locationType: "bin",
      locationId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantityOnHand: 0,
      quantityAllocated: 0,
      quantityAvailable: 0,
      quantityExpected: 5,
      earliestReceiptAt: null,
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });

    const mismatchRes = await postVirtualLocationTransferUseCase(scenario.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "receipt",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "quarantine",
      quantity: 5,
      fromLocationType: "external_supplier",
      fromLocationId: null,
      toLocationType: "bin",
      toLocationId: "bin-1",
      expectedCommitmentId: "comm-1",
      operationReference: "ASN-1",
    });
    expect(mismatchRes.ok).toBe(false);
    expect(scenario.commitments.get("comm-1")?.status).toBe("active");

    const altBinRes = await postVirtualLocationTransferUseCase(scenario.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "receipt",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      fromLocationType: "external_supplier",
      fromLocationId: null,
      toLocationType: "bin",
      toLocationId: "bin-2",
      expectedCommitmentId: "comm-1",
      operationReference: "ASN-1",
    });
    expect(altBinRes.ok).toBe(true);
    expect(scenario.commitments.get("comm-1")?.status).toBe("consumed");
    expect(scenario.quants.get("bin:bin-1:sku-1:null:good")?.quantityExpected).toBe(0);
    expect(scenario.quants.get("bin:bin-2:sku-1:null:good")?.quantityOnHand).toBe(5);
  });

  it("serializes suggestAndCommitPutawayInTx with lockWarehouseForUpdate before bin locks and checks post-lock capacity during Soft Freeze re-plan", async () => {
    const scenario = makePutawayAndVirtualPorts({ activeRole: "receiver", hasFallbackBin: false });
    const binA: PutawayCandidateBin = {
      id: "bin-a",
      zoneId: "zone-s",
      zoneType: "storage",
      canonicalAddress: "STOR-01-01-1-B",
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: 2,
      maxWeightKg: 10,
      maxLengthCm: 100,
      maxWidthCm: 100,
      maxHeightCm: 100,
      isActive: true,
      isFrozen: false,
      existingWeightKg: 0,
      existingSkuIds: [],
      existingBatchIds: [],
    };
    const binZ: PutawayCandidateBin = {
      ...binA,
      id: "bin-z",
      canonicalAddress: "STOR-01-01-1-C",
      pickSequence: 3,
    };
    scenario.candidateBins.push(binA, binZ);
    scenario.binRefs.set("bin-a", { ...binA, warehouseId: "wh-1" });
    scenario.binRefs.set("bin-z", { ...binZ, warehouseId: "wh-1" });

    // Lock order on putaway commit
    const lockOrder: string[] = [];
    const origWarehouseLock = scenario.ports.lockWarehouseForUpdate;
    const origBinLock = scenario.ports.topology.findBinByIdInTxForUpdate;
    scenario.ports.lockWarehouseForUpdate = async (tx, whId) => {
      lockOrder.push(`warehouse:${whId}`);
      return origWarehouseLock(tx, whId);
    };
    scenario.ports.topology.findBinByIdInTxForUpdate = async (tx, whId, binId) => {
      lockOrder.push(`bin:${binId}`);
      return origBinLock(tx, whId, binId);
    };

    const commitRes = await suggestAndCommitPutawayInTx(scenario.ports, {
      transaction: {},
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 2,
      commitExpected: true,
      sourceReference: "ASN-LOCK",
    });
    expect(commitRes.ok).toBe(true);
    expect(lockOrder[0]).toBe("warehouse:wh-1");

    // Soft Freeze re-plan post-lock capacity check:
    // Initial snapshot says bin-1 gets bin-a, but once bin-a is locked, bin-a fails Freeze so re-plan tries bin-a -> excluded,
    // wait: test post-lock live getBinLoadTotalsInTx: bin-1 initially selects bin-a (live load becomes 10kg after lock!),
    // while bin-z can only fit 1 of 2 commitments (5 * 2kg = 10kg <= 10kg; second 5 * 2kg must mark unplaced because mutableBins updates).
    scenario.commitments.clear();
    scenario.commitments.set("comm-1", {
      id: "comm-1",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: null,
      sourceReference: "ASN-1",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    scenario.commitments.set("comm-2", {
      id: "comm-2",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: null,
      sourceReference: "ASN-2",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    scenario.ports.stockQuants.getBinLoadTotalsInTx = async (_tx, _wh, binId) =>
      binId === "bin-a"
        ? { existingWeightKg: 8, hasUnweighedStock: false }
        : { existingWeightKg: 0, hasUnweighedStock: false };

    const redirectRes = await redirectExpectedOnSoftFreezeInTx(scenario.ports, {
      transaction: {},
      warehouseId: "wh-1",
      frozenBinId: "bin-1",
      actorUserId: "user-1",
    });
    expect(redirectRes.ok).toBe(true);
    if (redirectRes.ok) {
      expect(redirectRes.value.redirectedCount).toBe(1);
      expect(redirectRes.value.unplacedCount).toBe(1);
      expect(redirectRes.value.commitments.find((c) => c.id === "comm-1")?.binId).toBe("bin-z");
      expect(redirectRes.value.commitments.find((c) => c.id === "comm-2")?.isUnplaced).toBe(true);
    }
  });

  it("prevents phantom zero-balance quants on failed virtual transfers and blocks post-addition INT4 overflow", async () => {
    const scenario = makePutawayAndVirtualPorts({ activeRole: "receiver", hasFallbackBin: true });
    scenario.quants.set("bin:bin-1:sku-1:null:good", {
      id: "q-bin1",
      warehouseId: "wh-1",
      locationType: "bin",
      locationId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantityOnHand: 2_147_483_640,
      quantityAllocated: 0,
      quantityAvailable: 2_147_483_640,
      quantityExpected: 0,
      earliestReceiptAt: null,
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    scenario.ensureLockCalls.length = 0;

    // Overflow on receipt -> VALIDATION_ERROR and zero extra ensureAndLockQuantsInTx calls
    const overflowReceipt = await postVirtualLocationTransferUseCase(scenario.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "receipt",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 10,
      fromLocationType: "external_supplier",
      fromLocationId: null,
      toLocationType: "bin",
      toLocationId: "bin-1",
      operationReference: "ASN-OVER",
    });
    expect(overflowReceipt.ok).toBe(false);
    if (!overflowReceipt.ok) {
      expect(overflowReceipt.error.code).toBe("VALIDATION_ERROR");
    }
    expect(scenario.ensureLockCalls).toHaveLength(0);

    // Failed pick on bin-2 -> no phantom cart quant inserted
    const pickerScenario = makePutawayAndVirtualPorts({
      activeRole: "picker",
      hasFallbackBin: true,
    });
    pickerScenario.ensureLockCalls.length = 0;
    const emptyPick = await postVirtualLocationTransferUseCase(pickerScenario.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      movementKind: "pick",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      fromLocationType: "bin",
      fromLocationId: "bin-2",
      toLocationType: "cart_user",
      toLocationId: "user-1",
      operationReference: "PICK-MISS",
    });
    expect(emptyPick.ok).toBe(false);
    expect(pickerScenario.ensureLockCalls).toHaveLength(0);
    expect(pickerScenario.quants.size).toBe(0);
  });

  it("pre-validates INT4 overflow before Soft Freeze DB writes and skips ensureAndLockQuantsInTx on releaseExpectedCommitmentInTx", async () => {
    const scenario = makePutawayAndVirtualPorts({
      activeRole: "warehouse_manager",
      hasFallbackBin: true,
    });
    scenario.commitments.set("comm-overflow", {
      id: "comm-overflow",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 10,
      putawayRuleId: null,
      sourceReference: "ASN-INT4",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    scenario.quants.set("bin:bin-2:sku-1:null:good", {
      id: "q-bin2",
      warehouseId: "wh-1",
      locationType: "bin",
      locationId: "bin-2",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantityOnHand: 0,
      quantityAllocated: 0,
      quantityAvailable: 0,
      quantityExpected: 2_147_483_640,
      earliestReceiptAt: null,
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    scenario.ensureLockCalls.length = 0;

    const redirectOverflow = await redirectExpectedOnSoftFreezeInTx(scenario.ports, {
      transaction: {},
      warehouseId: "wh-1",
      frozenBinId: "bin-1",
      actorUserId: "user-1",
    });
    expect(redirectOverflow.ok).toBe(false);
    if (!redirectOverflow.ok) {
      expect(redirectOverflow.error.code).toBe("VALIDATION_ERROR");
    }
    expect(scenario.ensureLockCalls).toHaveLength(0);
    expect(scenario.commitments.get("comm-overflow")?.binId).toBe("bin-1");

    // releaseExpectedCommitmentInTx with no quant row should not insert a phantom 0/0/0 quant
    const releaseRes = await releaseExpectedCommitmentInTx(scenario.ports, {
      transaction: {},
      warehouseId: "wh-1",
      commitmentId: "comm-overflow",
    });
    expect(releaseRes.ok).toBe(true);
    expect(scenario.ensureLockCalls).toHaveLength(0);
    expect(scenario.quants.has("bin:bin-1:sku-1:null:good")).toBe(false);
  });

  it("re-validates Tier 4 dynamic-rule mixing restrictions on Pass 2 of redirectExpectedOnSoftFreezeInTx (AC-09)", async () => {
    const scenario = makePutawayAndVirtualPorts({
      activeRole: "warehouse_manager",
      hasFallbackBin: true,
    });
    // Add a third bin (bin-0, lower pickSequence) that passes Pass 1 for sku-2,
    // then becomes frozen on lock in Pass 2 so sku-2 falls back to bin-2 first.
    const bin0: PutawayCandidateBin = {
      id: "bin-0",
      zoneId: "zone-s",
      zoneType: "storage",
      canonicalAddress: "STOR-01-01-1-0",
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: 0,
      maxWeightKg: 100,
      maxLengthCm: 100,
      maxWidthCm: 100,
      maxHeightCm: 100,
      isActive: true,
      isFrozen: false,
      existingWeightKg: 0,
      existingSkuIds: [],
      existingBatchIds: [],
    };
    scenario.candidateBins.unshift(bin0);
    scenario.binRefs.set(bin0.id, { ...bin0, warehouseId: "wh-1" });

    // sku-1 has an active dynamic rule for an empty/unmatched zone with allowMixedSku: false.
    // Because no bin exists in zone-other, sku-1 falls back to Tier 4 (putawayRuleId: null),
    // which must still honor allowMixedSku: false from sku-1's matching dynamic rule.
    scenario.ports.putawayRules.listActiveForCascadeInTx = async () => [
      {
        id: "rule-sku1-nomix",
        warehouseId: "wh-1",
        ruleKind: "dynamic",
        staticBinId: null,
        skuId: "sku-1",
        skuCategoryId: null,
        targetZoneId: "zone-other",
        minTierLevel: null,
        maxTierLevel: null,
        priorityRank: 1,
        allowMixedSku: false,
        allowMixedBatch: true,
        isActive: true,
        createdAt: new Date("2026-12-14T10:00:00Z"),
        updatedAt: new Date("2026-12-14T10:00:00Z"),
      },
    ];

    scenario.ports.catalog.findSkuByIdInTx = async (_tx, _wh, skuId) => ({
      id: skuId,
      warehouseId: "wh-1",
      categoryId: null,
      skuCode: skuId.toUpperCase(),
      name: skuId.toUpperCase(),
      baseUom: "piece",
      weightKg: 2,
      lengthCm: 10,
      widthCm: 10,
      heightCm: 10,
      trackBatches: false,
      requiresExpiry: false,
      isActive: true,
    });

    // When Pass 2 locks bin-0, simulate bin-0 having just been frozen concurrently.
    const originalLockBin = scenario.ports.topology.findBinByIdInTxForUpdate;
    scenario.ports.topology.findBinByIdInTxForUpdate = async (tx, wh, binId) => {
      if (binId === "bin-0") {
        const ref = scenario.binRefs.get("bin-0");
        return ref ? { ...ref, isFrozen: true } : null;
      }
      return originalLockBin(tx, wh, binId);
    };

    // Commitment 1 (sku-2): Pass 1 picks bin-0; Pass 2 sees bin-0 frozen and re-plans to bin-2.
    scenario.commitments.set("comm-1", {
      id: "comm-1",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-2",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: null,
      sourceReference: "ASN-MIX-1",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      updatedAt: new Date("2026-12-14T12:00:00Z"),
    });
    // Commitment 2 (sku-1): Pass 1 picks bin-2 (Tier 4, putawayRuleId: null) because bin-0 already has sku-2.
    // In Pass 2, bin-2 now holds sku-2, so sku-1 MUST NOT be mixed into bin-2 and must become unplaced.
    scenario.commitments.set("comm-2", {
      id: "comm-2",
      warehouseId: "wh-1",
      binId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good",
      quantity: 5,
      putawayRuleId: null,
      sourceReference: "ASN-MIX-2",
      status: "active",
      isUnplaced: false,
      createdByUserId: "user-1",
      createdAt: new Date("2026-12-14T12:00:01Z"),
      updatedAt: new Date("2026-12-14T12:00:01Z"),
    });

    const redirectRes = await redirectExpectedOnSoftFreezeInTx(scenario.ports, {
      transaction: {},
      warehouseId: "wh-1",
      frozenBinId: "bin-1",
      actorUserId: "user-1",
    });
    expect(redirectRes.ok).toBe(true);
    if (!redirectRes.ok) return;
    expect(redirectRes.value.redirectedCount).toBe(1);
    expect(redirectRes.value.unplacedCount).toBe(1);
    expect(scenario.commitments.get("comm-1")?.binId).toBe("bin-2");
    expect(scenario.commitments.get("comm-2")?.isUnplaced).toBe(true);
    expect(scenario.commitments.get("comm-2")?.binId).toBe("bin-1");
  });
});
