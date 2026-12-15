import { describe, expect, it } from "vitest";
import {
  checkBinCapacity,
  compareStockQuantLockKeys,
  computeEarliestReceiptAfterOutflow,
  computeEarliestReceiptOnInflow,
  INVENTORY_ERROR_REASONS,
  resolveWarehouseLocalDate,
  selectFefoFifoSlices,
  sortAndDeduplicateLockKeys,
  splitManualMoveQuantities,
  suggestPutawayBin,
  validateAdjustmentReason,
  validatePositiveIntegerQuantity,
  validatePutawayRuleInput,
} from "./index";

describe("T2: inventory domain invariants, capacity, putaway, FEFO/FIFO", () => {
  it("orders stock_quants lock keys canonically with batchId NULLS FIRST and deduplicates", () => {
    const keys = [
      {
        locationId: "bin-b",
        locationType: "bin" as const,
        skuId: "sku-1",
        batchId: "batch-2",
        qualityStatus: "good" as const,
      },
      {
        locationId: "bin-a",
        locationType: "bin" as const,
        skuId: "sku-1",
        batchId: "batch-1",
        qualityStatus: "good" as const,
      },
      {
        locationId: "bin-a",
        locationType: "bin" as const,
        skuId: "sku-1",
        batchId: null,
        qualityStatus: "good" as const,
      },
      {
        locationId: "bin-a",
        locationType: "bin" as const,
        skuId: "sku-1",
        batchId: null,
        qualityStatus: "good" as const,
      },
    ];

    const sorted = sortAndDeduplicateLockKeys(keys);
    expect(sorted).toHaveLength(3);
    const first = sorted[0];
    const second = sorted[1];
    const third = sorted[2];
    expect(first?.locationId).toBe("bin-a");
    expect(first?.batchId).toBeNull();
    expect(second?.batchId).toBe("batch-1");
    expect(third?.locationId).toBe("bin-b");
    if (first && second) {
      expect(compareStockQuantLockKeys(first, second)).toBeLessThan(0);
    }
  });

  it("preserves single-timestamp FIFO lineage and consumes Available Stock before allocated", () => {
    const tEarly = new Date("2026-12-01T08:00:00Z");
    const tLate = new Date("2026-12-10T08:00:00Z");

    expect(
      computeEarliestReceiptOnInflow({
        currentOnHand: 0,
        currentEarliestReceiptAt: null,
        incomingEarliestReceiptAt: tLate,
      }),
    ).toEqual(tLate);

    expect(
      computeEarliestReceiptOnInflow({
        currentOnHand: 5,
        currentEarliestReceiptAt: tLate,
        incomingEarliestReceiptAt: tEarly,
      }),
    ).toEqual(tEarly);

    expect(
      computeEarliestReceiptAfterOutflow({
        nextOnHand: 0,
        currentEarliestReceiptAt: tEarly,
      }),
    ).toBeNull();

    const split = splitManualMoveQuantities({
      sourceOnHand: 10,
      sourceAllocated: 4,
      moveQuantity: 8,
    });
    expect(split.ok).toBe(true);
    if (split.ok) {
      expect(split.value).toEqual({ movedAvailable: 6, movedAllocated: 2 });
    }
  });

  it("enforces Base UoM metric weight (on-hand + expected + incoming) and per-unit dimensions", () => {
    const missingWeight = checkBinCapacity({
      bin: { maxWeightKg: 100, maxLengthCm: 50, maxWidthCm: 50, maxHeightCm: 50 },
      sku: { weightKg: null, lengthCm: 10, widthCm: 10, heightCm: 10 },
      existingWeightKg: 10,
      incomingQuantity: 2,
    });
    expect(missingWeight.ok).toBe(false);
    if (!missingWeight.ok) {
      expect(missingWeight.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.SKU_WEIGHT_REQUIRED_FOR_BIN,
      );
    }

    const weightExceeded = checkBinCapacity({
      bin: { maxWeightKg: 25, maxLengthCm: 50, maxWidthCm: 50, maxHeightCm: 50 },
      sku: { weightKg: 2.5, lengthCm: 10, widthCm: 10, heightCm: 10 },
      existingWeightKg: 20, // includes on-hand + expected
      incomingQuantity: 3, // +7.5 kg = 27.5 kg > 25 kg
    });
    expect(weightExceeded.ok).toBe(false);
    if (!weightExceeded.ok) {
      expect(weightExceeded.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.BIN_WEIGHT_CAPACITY_EXCEEDED,
      );
    }

    const dimensionExceeded = checkBinCapacity({
      bin: { maxWeightKg: 100, maxLengthCm: 30, maxWidthCm: 30, maxHeightCm: 30 },
      sku: { weightKg: 1, lengthCm: 35, widthCm: 10, heightCm: 10 },
      existingWeightKg: 0,
      incomingQuantity: 1,
    });
    expect(dimensionExceeded.ok).toBe(false);
    if (!dimensionExceeded.ok) {
      expect(dimensionExceeded.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.BIN_DIMENSION_CAPACITY_EXCEEDED,
      );
    }
  });

  it("routes putaway across 4 tiers: Quarantine -> Static Bin -> Dynamic Rule -> Dynamic Storage", () => {
    const sku = {
      id: "sku-1",
      categoryId: "cat-1",
      weightKg: 2,
      lengthCm: 10,
      widthCm: 10,
      heightCm: 10,
    };

    const bins = [
      {
        id: "bin-q",
        zoneId: "zone-q",
        zoneType: "quarantine" as const,
        canonicalAddress: "QUAR-01-01-1-A",
        tierLevel: 1,
        storageMode: "dynamic" as const,
        pickSequence: 1,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
        isActive: true,
        isFrozen: false,
        existingWeightKg: 0,
        existingSkuIds: [] as string[],
        existingBatchIds: [] as string[],
      },
      {
        id: "bin-static-frozen",
        zoneId: "zone-s",
        zoneType: "storage" as const,
        canonicalAddress: "STOR-01-01-1-A",
        tierLevel: 1,
        storageMode: "static" as const,
        pickSequence: 1,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
        isActive: true,
        isFrozen: true,
        existingWeightKg: 0,
        existingSkuIds: [] as string[],
        existingBatchIds: [] as string[],
      },
      {
        id: "bin-dyn-tier2",
        zoneId: "zone-s",
        zoneType: "storage" as const,
        canonicalAddress: "STOR-01-01-2-A",
        tierLevel: 2,
        storageMode: "dynamic" as const,
        pickSequence: 5,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
        isActive: true,
        isFrozen: false,
        existingWeightKg: 0,
        existingSkuIds: [] as string[],
        existingBatchIds: [] as string[],
      },
    ];

    const rules = [
      {
        id: "rule-static",
        ruleKind: "static_bin" as const,
        staticBinId: "bin-static-frozen",
        skuId: "sku-1",
        skuCategoryId: null,
        targetZoneId: null,
        minTierLevel: null,
        maxTierLevel: null,
        allowMixedSku: false,
        allowMixedBatch: true,
        priorityRank: 1,
        isActive: true,
        createdAt: new Date("2026-12-01T00:00:00Z"),
      },
      {
        id: "rule-dyn",
        ruleKind: "dynamic" as const,
        staticBinId: null,
        skuId: "sku-1",
        skuCategoryId: null,
        targetZoneId: "zone-s",
        minTierLevel: 2,
        maxTierLevel: 3,
        allowMixedSku: true,
        allowMixedBatch: true,
        priorityRank: 5,
        isActive: true,
        createdAt: new Date("2026-12-02T00:00:00Z"),
      },
    ];

    // Tier 1: Quarantine for defect/quarantine/held batch
    const tier1 = suggestPutawayBin({
      sku,
      batchId: null,
      isBatchHeld: false,
      qualityStatus: "quarantine",
      incomingQuantity: 5,
      bins,
      rules,
    });
    expect(tier1).toEqual({
      targetBinId: "bin-q",
      tierMatched: 1,
      putawayRuleId: null,
    });

    // Tier 2 frozen -> falls through to Tier 3 dynamic rule
    const tier3 = suggestPutawayBin({
      sku,
      batchId: null,
      isBatchHeld: false,
      qualityStatus: "good",
      incomingQuantity: 5,
      bins,
      rules,
    });
    expect(tier3).toEqual({
      targetBinId: "bin-dyn-tier2",
      tierMatched: 3,
      putawayRuleId: "rule-dyn",
    });
  });

  it("selects FEFO/FIFO slices using warehouse-local calendar date and handles partial mode with zero stock", () => {
    const localToday = resolveWarehouseLocalDate("Europe/Kyiv", new Date("2026-12-14T22:30:00Z"));
    // 22:30 UTC on Dec 14 is 00:30 EET on Dec 15 in Europe/Kyiv
    expect(localToday).toBe("2026-12-15");

    const result = selectFefoFifoSlices({
      skuId: "sku-1",
      requestedQuantity: 10,
      mode: "all_or_nothing",
      skuRequiresExpiry: true,
      warehouseLocalToday: "2026-12-15",
      candidates: [
        {
          binId: "bin-expired",
          canonicalAddress: "A-01-01-1-A",
          pickSequence: 1,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: false,
          skuId: "sku-1",
          batchId: "batch-exp",
          qualityStatus: "good",
          quantityOnHand: 10,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
          batchExpiryDate: "2026-12-14",
          isBatchHeld: false,
        },
        {
          binId: "bin-today",
          canonicalAddress: "A-01-01-1-B",
          pickSequence: 2,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: false,
          skuId: "sku-1",
          batchId: "batch-today",
          qualityStatus: "good",
          quantityOnHand: 6,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-02T00:00:00Z"),
          batchExpiryDate: "2026-12-15", // equal to today -> valid!
          isBatchHeld: false,
        },
        {
          binId: "bin-later",
          canonicalAddress: "A-01-01-1-C",
          pickSequence: 3,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: false,
          skuId: "sku-1",
          batchId: "batch-later",
          qualityStatus: "good",
          quantityOnHand: 8,
          quantityAllocated: 2,
          earliestReceiptAt: new Date("2026-12-03T00:00:00Z"),
          batchExpiryDate: "2026-12-20",
          isBatchHeld: false,
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.shortfall).toBe(0);
      expect(result.value.slices).toEqual([
        {
          binId: "bin-today",
          skuId: "sku-1",
          batchId: "batch-today",
          qualityStatus: "good",
          quantity: 6,
        },
        {
          binId: "bin-later",
          skuId: "sku-1",
          batchId: "batch-later",
          qualityStatus: "good",
          quantity: 4,
        },
      ]);
      expect(result.value.excludedReasons).toEqual([
        { binId: "bin-expired", batchId: "batch-exp", reason: "expired" },
      ]);
    }

    const partialZero = selectFefoFifoSlices({
      skuId: "sku-1",
      requestedQuantity: 5,
      mode: "partial",
      skuRequiresExpiry: false,
      warehouseLocalToday: "2026-12-15",
      candidates: [],
    });
    expect(partialZero.ok).toBe(true);
    if (partialZero.ok) {
      expect(partialZero.value).toEqual({
        slices: [],
        allocatedQuantity: 0,
        shortfall: 5,
        excludedReasons: [],
      });
    }
  });

  it("validates putaway rules and lost_and_found reason explanations", () => {
    const missingOtherNote = validateAdjustmentReason("other", "   ");
    expect(missingOtherNote.ok).toBe(false);

    const invalidRule = validatePutawayRuleInput({
      ruleKind: "dynamic",
      staticBinId: null,
      skuId: null,
      skuCategoryId: null,
      targetZoneId: "zone-1",
      minTierLevel: 3,
      maxTierLevel: 1,
      allowMixedSku: true,
      allowMixedBatch: true,
      priorityRank: 1,
    });
    expect(invalidRule.ok).toBe(false);
  });

  it("handles FEFO all-or-nothing shortfall, frozen/held exclusions, and Tier 4 fallback with mixing guard", () => {
    const insufficient = selectFefoFifoSlices({
      skuId: "sku-1",
      requestedQuantity: 10,
      mode: "all_or_nothing",
      skuRequiresExpiry: false,
      warehouseLocalToday: "2026-12-15",
      candidates: [
        {
          binId: "bin-frozen",
          canonicalAddress: "A-01-01-1-A",
          pickSequence: 1,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: true,
          skuId: "sku-1",
          batchId: null,
          qualityStatus: "good",
          quantityOnHand: 20,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
          batchExpiryDate: null,
          isBatchHeld: false,
        },
        {
          binId: "bin-held",
          canonicalAddress: "A-01-01-1-B",
          pickSequence: 2,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: false,
          skuId: "sku-1",
          batchId: "batch-h",
          qualityStatus: "good",
          quantityOnHand: 5,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-02T00:00:00Z"),
          batchExpiryDate: null,
          isBatchHeld: true,
        },
        {
          binId: "bin-defect",
          canonicalAddress: "A-01-01-1-C",
          pickSequence: 3,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: false,
          skuId: "sku-1",
          batchId: null,
          qualityStatus: "defect",
          quantityOnHand: 5,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-03T00:00:00Z"),
          batchExpiryDate: null,
          isBatchHeld: false,
        },
      ],
    });
    expect(insufficient.ok).toBe(false);
    if (!insufficient.ok) {
      expect(insufficient.error.code).toBe("INSUFFICIENT_STOCK");
      expect(insufficient.error.details?.shortfall).toBe(10);
    }

    const tier4Fallback = suggestPutawayBin({
      sku: {
        id: "sku-2",
        categoryId: null,
        weightKg: 1,
        lengthCm: 5,
        widthCm: 5,
        heightCm: 5,
      },
      batchId: null,
      isBatchHeld: false,
      qualityStatus: "good",
      incomingQuantity: 2,
      bins: [
        {
          id: "bin-empty-dyn",
          zoneId: "zone-s",
          zoneType: "storage",
          canonicalAddress: "STOR-01-01-3-A",
          tierLevel: 3,
          storageMode: "dynamic",
          pickSequence: 10,
          maxWeightKg: 50,
          maxLengthCm: 50,
          maxWidthCm: 50,
          maxHeightCm: 50,
          isActive: true,
          isFrozen: false,
          existingWeightKg: 0,
          existingSkuIds: [],
          existingBatchIds: [],
        },
      ],
      rules: [],
    });
    expect(tier4Fallback).toEqual({
      targetBinId: "bin-empty-dyn",
      tierMatched: 4,
      putawayRuleId: null,
    });
  });

  it("breaks FEFO equal-expiry ties by pickSequence then canonicalAddress rather than earliestReceiptAt (AC-07)", () => {
    const result = selectFefoFifoSlices({
      skuId: "sku-exp",
      requestedQuantity: 5,
      mode: "partial",
      skuRequiresExpiry: true,
      warehouseLocalToday: "2026-12-14",
      candidates: [
        {
          binId: "bin-older-receipt-seq20",
          canonicalAddress: "A-01-01-1-A",
          pickSequence: 20,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: false,
          skuId: "sku-exp",
          batchId: "batch-b",
          qualityStatus: "good",
          quantityOnHand: 5,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-01T00:00:00Z"),
          batchExpiryDate: "2026-12-31",
          isBatchHeld: false,
        },
        {
          binId: "bin-newer-receipt-seq10",
          canonicalAddress: "A-02-01-1-A",
          pickSequence: 10,
          zoneType: "storage",
          isBinActive: true,
          isBinFrozen: false,
          skuId: "sku-exp",
          batchId: "batch-a",
          qualityStatus: "good",
          quantityOnHand: 5,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-10T00:00:00Z"),
          batchExpiryDate: "2026-12-31",
          isBatchHeld: false,
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.slices[0]?.binId).toBe("bin-newer-receipt-seq10");
    }
  });

  it("rejects quantities and priority ranks exceeding PostgreSQL INT4 upper bound (AC-02, AC-08)", () => {
    const overInt4 = validatePositiveIntegerQuantity(2_147_483_648, "quantity");
    expect(overInt4.ok).toBe(false);

    const ruleOverInt4 = validatePutawayRuleInput({
      ruleKind: "dynamic",
      staticBinId: null,
      skuId: "sku-1",
      skuCategoryId: null,
      targetZoneId: "zone-1",
      minTierLevel: null,
      maxTierLevel: null,
      allowMixedSku: true,
      allowMixedBatch: true,
      priorityRank: 2_147_483_648,
    });
    expect(ruleOverInt4.ok).toBe(false);
  });

  it("skips weight-capped candidate bins that already hold unweighed stock (AC-09, AC-12)", () => {
    const match = suggestPutawayBin({
      sku: {
        id: "sku-weighed",
        categoryId: null,
        weightKg: 2,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
      },
      batchId: null,
      isBatchHeld: false,
      qualityStatus: "good",
      incomingQuantity: 1,
      bins: [
        {
          id: "bin-unweighed",
          zoneId: "zone-s",
          zoneType: "storage",
          canonicalAddress: "STOR-01-01-1-A",
          tierLevel: 1,
          storageMode: "dynamic",
          pickSequence: 1,
          maxWeightKg: 50,
          maxLengthCm: 100,
          maxWidthCm: 100,
          maxHeightCm: 100,
          isActive: true,
          isFrozen: false,
          existingWeightKg: 0,
          hasUnweighedStock: true,
          existingSkuIds: ["sku-unweighed"],
          existingBatchIds: [],
        },
        {
          id: "bin-clean",
          zoneId: "zone-s",
          zoneType: "storage",
          canonicalAddress: "STOR-01-01-1-B",
          tierLevel: 1,
          storageMode: "dynamic",
          pickSequence: 2,
          maxWeightKg: 50,
          maxLengthCm: 100,
          maxWidthCm: 100,
          maxHeightCm: 100,
          isActive: true,
          isFrozen: false,
          existingWeightKg: 0,
          hasUnweighedStock: false,
          existingSkuIds: [],
          existingBatchIds: [],
        },
      ],
      rules: [],
    });
    expect(match?.targetBinId).toBe("bin-clean");
  });
});
