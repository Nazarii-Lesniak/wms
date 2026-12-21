import { describe, expect, it } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";
import { INVENTORY_ERROR_REASONS, type StockQuantLockKey } from "../domain";
import {
  allocateStockFefoFifoInTx,
  allocateStockFefoFifoUseCase,
  releaseStockAllocationInTx,
  releaseStockAllocationUseCase,
} from "./fefo-fifo-use-cases";
import type { InventoryAppPorts, StockQuantRecord } from "./ports";
import { previewFefoFifoAllocationQuery } from "./queries";

function makeFefoPorts(overrides?: {
  activeRole?: string;
  isMember?: boolean;
  timezone?: string;
  skuActive?: boolean;
  skuRequiresExpiry?: boolean;
  allocatedInitial?: number;
}) {
  const quants = new Map<string, StockQuantRecord>([
    [
      "bin-1:batch-1",
      {
        id: "q-1",
        warehouseId: "wh-1",
        locationType: "bin",
        locationId: "bin-1",
        skuId: "sku-1",
        batchId: "batch-1",
        qualityStatus: "good",
        quantityOnHand: 10,
        quantityAllocated: overrides?.allocatedInitial ?? 2,
        quantityAvailable: 10 - (overrides?.allocatedInitial ?? 2),
        quantityExpected: 0,
        earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
        createdAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
      },
    ],
  ]);

  const candidates = [
    {
      binId: "bin-1",
      canonicalAddress: "STOR-01-01-1-A",
      pickSequence: 1,
      zoneType: "storage" as const,
      isBinActive: true,
      isBinFrozen: false,
      skuId: "sku-1",
      batchId: "batch-1",
      qualityStatus: "good" as const,
      quantityOnHand: 10,
      quantityAllocated: overrides?.allocatedInitial ?? 2,
      earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
      batchExpiryDate: "2026-12-20",
      isBatchHeld: false,
    },
  ];

  const ports: InventoryAppPorts = {
    generateId: () => "id-1",
    now: () => new Date("2026-12-14T12:00:00Z"),
    runInTransaction: async (work) => work({}),
    requireWarehouseMember: async () =>
      overrides?.isMember === false
        ? err(createAppError("NOT_FOUND", "Warehouse not found."))
        : ok({
            warehouseId: "wh-1",
            activeRole: overrides?.activeRole ?? "wms_operator",
            isSandbox: false,
            timezone: overrides?.timezone ?? "Europe/Kyiv",
          }),
    lockWarehouseForUpdate: async () => ({
      id: "wh-1",
      timezone: overrides?.timezone ?? "Europe/Kyiv",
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
      findBinByIdInTx: async () => null,
      findBinByIdInTxForUpdate: async () => null,
    },
    catalog: {
      findSkuByIdInTx: async () => ({
        id: "sku-1",
        warehouseId: "wh-1",
        categoryId: null,
        skuCode: "SKU-1",
        name: "SKU 1",
        baseUom: "piece",
        weightKg: 1,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
        trackBatches: true,
        requiresExpiry: overrides?.skuRequiresExpiry ?? true,
        isActive: overrides?.skuActive ?? true,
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
      ensureAndLockQuantsInTx: async (_tx, _wh, keys: readonly StockQuantLockKey[]) =>
        keys
          .map((k) => quants.get(`${k.locationId}:${k.batchId ?? "null"}`))
          .filter((q): q is StockQuantRecord => Boolean(q)),
      lockQuantByNaturalKeyIfExistsInTx: async (_tx, _wh, key) =>
        quants.get(`${key.locationId}:${key.batchId ?? "null"}`) ?? null,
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
      listFefoCandidatesInTxForUpdate: async () => candidates,
      listFefoCandidatesReadOnly: async () => candidates,
      listPutawayCandidateBinsInTx: async () => [],
      getBinLoadTotalsInTx: async () => ({ existingWeightKg: 0, hasUnweighedStock: false }),
    },
    stockLedger: {
      insertEntryInTx: async () => {
        throw new Error("unused");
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
      relocateAllocatedStockInTx: async () => ({ ok: true, value: undefined }),
    },
  };

  return { ports, quants };
}

describe("T7: FEFO/FIFO allocation, release, and read-only preview", () => {
  it("allocates slices in-tx, supports partial mode, and enforces role authZ", async () => {
    const denied = makeFefoPorts({ activeRole: "picker" });
    const deniedRes = await allocateStockFefoFifoUseCase(denied.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      quantity: 5,
      mode: "all_or_nothing",
    });
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) {
      expect(deniedRes.error.code).toBe("FORBIDDEN");
    }

    const okOperator = makeFefoPorts({ allocatedInitial: 2 });
    const allocRes = await allocateStockFefoFifoInTx(okOperator.ports, {
      transaction: {},
      warehouseId: "wh-1",
      skuId: "sku-1",
      quantity: 5,
      mode: "all_or_nothing",
    });
    expect(allocRes.ok).toBe(true);
    if (allocRes.ok) {
      expect(allocRes.value.slices[0]?.quantity).toBe(5);
      expect(okOperator.quants.get("bin-1:batch-1")?.quantityAllocated).toBe(7);
    }

    const partialRes = await allocateStockFefoFifoInTx(
      makeFefoPorts({ allocatedInitial: 10 }).ports,
      {
        transaction: {},
        warehouseId: "wh-1",
        skuId: "sku-1",
        quantity: 4,
        mode: "partial",
      },
    );
    expect(partialRes.ok).toBe(true);
    if (partialRes.ok) {
      expect(partialRes.value.slices).toEqual([]);
      expect(partialRes.value.shortfall).toBe(4);
    }
  });

  it("releases allocated slices atomically and blocks over-release without phantom zero-balance quant inserts", async () => {
    const { ports, quants } = makeFefoPorts({ allocatedInitial: 5 });
    let ensureCalledCount = 0;
    const originalEnsure = ports.stockQuants.ensureAndLockQuantsInTx;
    ports.stockQuants.ensureAndLockQuantsInTx = async (tx, whId, keys) => {
      ensureCalledCount += 1;
      return originalEnsure(tx, whId, keys);
    };

    const missingRelease = await releaseStockAllocationInTx(ports, {
      transaction: {},
      warehouseId: "wh-1",
      slices: [
        {
          binId: "bin-missing",
          skuId: "sku-1",
          batchId: "batch-1",
          qualityStatus: "good",
          quantity: 1,
        },
      ],
    });
    expect(missingRelease.ok).toBe(false);
    expect(ensureCalledCount).toBe(0);

    const overRelease = await releaseStockAllocationInTx(ports, {
      transaction: {},
      warehouseId: "wh-1",
      slices: [
        {
          binId: "bin-1",
          skuId: "sku-1",
          batchId: "batch-1",
          qualityStatus: "good",
          quantity: 6,
        },
      ],
    });
    expect(overRelease.ok).toBe(false);
    if (!overRelease.ok) {
      expect(overRelease.error.code).toBe("INSUFFICIENT_STOCK");
      expect(overRelease.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ALLOCATED_FOR_RELEASE,
      );
    }

    const validRelease = await releaseStockAllocationUseCase(ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      slices: [
        {
          binId: "bin-1",
          skuId: "sku-1",
          batchId: "batch-1",
          qualityStatus: "good",
          quantity: 3,
        },
      ],
    });
    expect(validRelease.ok).toBe(true);
    expect(quants.get("bin-1:batch-1")?.quantityAllocated).toBe(2);
  });

  it("previews FEFO/FIFO allocation read-only for members and hides non-member warehouses", async () => {
    const nonMember = makeFefoPorts({ isMember: false });
    const hidden = await previewFefoFifoAllocationQuery(nonMember.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      quantity: 5,
      mode: "all_or_nothing",
    });
    expect(hidden.ok).toBe(false);
    if (!hidden.ok) {
      expect(hidden.error.code).toBe("NOT_FOUND");
    }

    const member = makeFefoPorts({ activeRole: "inventory_auditor", allocatedInitial: 4 });
    const preview = await previewFefoFifoAllocationQuery(member.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      quantity: 8,
      mode: "all_or_nothing",
    });
    expect(preview.ok).toBe(false);
    if (!preview.ok) {
      expect(preview.error.code).toBe("INSUFFICIENT_STOCK");
      expect(preview.error.details?.shortfall).toBe(2);
    }
  });

  it("validates all allocation slices before mutating any stock quant", async () => {
    const scenario = makeFefoPorts({ allocatedInitial: 0 });
    let updateCount = 0;
    const origUpdate = scenario.ports.stockQuants.updateQuantBalancesInTx;
    scenario.ports.stockQuants.updateQuantBalancesInTx = async (...args) => {
      updateCount += 1;
      return origUpdate(...args);
    };
    scenario.ports.stockQuants.listFefoCandidatesInTxForUpdate = async () => [
      {
        binId: "bin-1",
        canonicalAddress: "STOR-01-01-1-A",
        pickSequence: 1,
        zoneType: "storage",
        isBinActive: true,
        isBinFrozen: false,
        skuId: "sku-1",
        batchId: "batch-1",
        qualityStatus: "good",
        quantityOnHand: 5,
        quantityAllocated: 0,
        earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
        batchExpiryDate: "2026-12-20",
        isBatchHeld: false,
      },
      {
        binId: "bin-2",
        canonicalAddress: "STOR-01-01-1-B",
        pickSequence: 2,
        zoneType: "storage",
        isBinActive: true,
        isBinFrozen: false,
        skuId: "sku-1",
        batchId: "batch-2",
        qualityStatus: "good",
        quantityOnHand: 5,
        quantityAllocated: 0,
        earliestReceiptAt: new Date("2026-12-02T00:00:00Z"),
        batchExpiryDate: "2026-12-21",
        isBatchHeld: false,
      },
    ];
    // bin-2 quant in DB has only 2 on-hand left concurrently
    scenario.quants.set("bin-2:batch-2", {
      id: "q-2",
      warehouseId: "wh-1",
      locationType: "bin",
      locationId: "bin-2",
      skuId: "sku-1",
      batchId: "batch-2",
      qualityStatus: "good",
      quantityOnHand: 2,
      quantityAllocated: 0,
      quantityAvailable: 2,
      quantityExpected: 0,
      earliestReceiptAt: new Date("2026-12-02T00:00:00Z"),
      createdAt: new Date("2026-12-02T00:00:00Z"),
      updatedAt: new Date("2026-12-02T00:00:00Z"),
    });

    const result = await allocateStockFefoFifoUseCase(scenario.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      skuId: "sku-1",
      quantity: 8,
      mode: "all_or_nothing",
    });
    expect(result.ok).toBe(false);
    expect(updateCount).toBe(0);
    expect(scenario.quants.get("bin-1:batch-1")?.quantityAllocated).toBe(0);
  });
});
