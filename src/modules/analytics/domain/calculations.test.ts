import { describe, expect, it } from "vitest";
import {
  ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS,
  analyticsManagementRoleRequiredError,
  analyticsRefreshCooldownActiveError,
  analyticsUnsupportedFilterError,
  buildContinuousDailyFlowSeries,
  computeAbcClassification,
  computeCycleCountAccuracy,
  computeHistorySpanDays,
  computeZoneFillRates,
  OVERVIEW_IDLE_TIMEOUT_MS,
  OVERVIEW_POLL_INTERVAL_MS,
  parseDashboardFilters,
  pickDefaultBaseUom,
  splitDeadStockLots,
  summarizeShrinkageAndSurplus,
} from "./index";

describe("T5: analytics domain rules, strict filters, and role-discriminated DTOs", () => {
  it("exports constants and analytics.* error factories", () => {
    expect(ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS).toBe(5);
    expect(OVERVIEW_POLL_INTERVAL_MS).toBe(9_000);
    expect(OVERVIEW_IDLE_TIMEOUT_MS).toBe(90_000);

    expect(analyticsUnsupportedFilterError("periodDays").details?.reason).toBe(
      "analytics.unsupported_filter",
    );
    expect(analyticsManagementRoleRequiredError().details?.reason).toBe(
      "analytics.management_role_required",
    );
    expect(analyticsRefreshCooldownActiveError(3).details?.reason).toBe(
      "analytics.refresh_cooldown_active",
    );
  });

  it("strictly validates periodDays (7/30/90), deadStockDays (30/60/90), and baseUom", () => {
    const valid = parseDashboardFilters({
      periodDays: 30,
      deadStockDays: 60,
      baseUom: "piece",
      availableUoms: ["piece", "gram"],
    });
    expect(valid.ok).toBe(true);

    const invalidPeriod = parseDashboardFilters({
      periodDays: 14,
      deadStockDays: 30,
      baseUom: "piece",
      availableUoms: ["piece"],
    });
    expect(invalidPeriod.ok).toBe(false);
    if (!invalidPeriod.ok) {
      expect(invalidPeriod.error.code).toBe("VALIDATION_ERROR");
      expect(invalidPeriod.error.details?.reason).toBe("analytics.unsupported_filter");
    }

    const invalidDeadStock = parseDashboardFilters({
      periodDays: 7,
      deadStockDays: 45,
      baseUom: "piece",
      availableUoms: ["piece"],
    });
    expect(invalidDeadStock.ok).toBe(false);

    expect(
      pickDefaultBaseUom([
        { baseUom: "piece", activeSkuCount: 5 },
        { baseUom: "gram", activeSkuCount: 5 },
      ]),
    ).toBe("gram");
    expect(
      pickDefaultBaseUom([
        { baseUom: "piece", activeSkuCount: 18 },
        { baseUom: "gram", activeSkuCount: 6 },
      ]),
    ).toBe("piece");
  });

  it("computes Fill Rate with null for zero-capacity Storage zones", () => {
    const zones = computeZoneFillRates([
      {
        zoneId: "z1",
        zoneCode: "STG",
        zoneDisplayName: "Storage A",
        activeStorageBinCount: 4,
        occupiedStorageBinCount: 3,
        softFrozenBinCount: 1,
      },
      {
        zoneId: "z2",
        zoneCode: "EMPTY",
        zoneDisplayName: "Empty Storage",
        activeStorageBinCount: 0,
        occupiedStorageBinCount: 0,
        softFrozenBinCount: 0,
      },
    ]);

    expect(zones[0]?.fillRatePercent).toBe(75);
    expect(zones[1]?.fillRatePercent).toBeNull();
  });

  it("computes Pareto 80/95 ABC classification with deterministic skuCode tie-break and zero-volume guard", () => {
    const emptyAbc = computeAbcClassification([], 4, "piece");
    expect(emptyAbc.hasShippedVolume).toBe(false);
    expect(emptyAbc.items).toEqual([]);
    expect(emptyAbc.zeroVolumeActiveSkuCount).toBe(4);

    const abc = computeAbcClassification(
      [
        { skuId: "s2", skuCode: "SKU-B", skuName: "B", dispatchedQuantity: 40 },
        { skuId: "s1", skuCode: "SKU-A", skuName: "A", dispatchedQuantity: 40 },
        { skuId: "s3", skuCode: "SKU-C", skuName: "C", dispatchedQuantity: 15 },
        { skuId: "s4", skuCode: "SKU-D", skuName: "D", dispatchedQuantity: 5 },
      ],
      2,
      "piece",
    );
    expect(abc.hasShippedVolume).toBe(true);
    expect(abc.zeroVolumeActiveSkuCount).toBe(2);
    expect(abc.classCounts).toEqual({ a: 2, b: 1, c: 1 });
    expect(abc.items.map((item) => [item.skuCode, item.classification])).toEqual([
      ["SKU-A", "A"],
      ["SKU-B", "A"],
      ["SKU-C", "B"],
      ["SKU-D", "C"],
    ]);
  });

  it("splits Dead Stock into actionable vs held/expired lots by age threshold", () => {
    const now = new Date("2026-12-25T12:00:00.000Z");
    const result = splitDeadStockLots(
      [
        {
          skuId: "s1",
          skuCode: "SKU-1",
          skuName: "Fresh",
          baseUom: "piece",
          batchId: null,
          batchCode: null,
          binId: "b1",
          canonicalAddress: "STG-01-01-1-A",
          quantityOnHand: 10,
          earliestReceiptAt: new Date("2026-12-10T00:00:00.000Z"),
          isBatchHold: false,
          expiryDate: null,
        },
        {
          skuId: "s2",
          skuCode: "SKU-2",
          skuName: "Slow Actionable",
          baseUom: "piece",
          batchId: null,
          batchCode: null,
          binId: "b2",
          canonicalAddress: "STG-01-01-2-A",
          quantityOnHand: 20,
          earliestReceiptAt: new Date("2026-10-01T00:00:00.000Z"),
          isBatchHold: false,
          expiryDate: "2027-06-01",
        },
        {
          skuId: "s3",
          skuCode: "SKU-3",
          skuName: "Held Lot",
          baseUom: "piece",
          batchId: "lot3",
          batchCode: "LOT-3",
          binId: "b3",
          canonicalAddress: "STG-01-01-3-A",
          quantityOnHand: 15,
          earliestReceiptAt: new Date("2026-10-01T00:00:00.000Z"),
          isBatchHold: true,
          expiryDate: "2027-06-01",
        },
        {
          skuId: "s4",
          skuCode: "SKU-4",
          skuName: "Expired Lot",
          baseUom: "piece",
          batchId: "lot4",
          batchCode: "LOT-4",
          binId: "b4",
          canonicalAddress: "STG-01-02-1-A",
          quantityOnHand: 5,
          earliestReceiptAt: new Date("2026-10-01T00:00:00.000Z"),
          isBatchHold: false,
          expiryDate: "2026-12-01",
        },
        {
          skuId: "s5",
          skuCode: "SKU-5",
          skuName: "Dispatched Aged Lot",
          baseUom: "piece",
          batchId: "lot5",
          batchCode: "LOT-5",
          binId: "b5",
          canonicalAddress: "STG-01-02-2-A",
          quantityOnHand: 12,
          earliestReceiptAt: new Date("2026-09-01T00:00:00.000Z"),
          isBatchHold: false,
          expiryDate: "2027-06-01",
          hadOutboundInWindow: true,
        },
      ],
      30,
      "Europe/Kyiv",
      now,
    );

    expect(result.actionableLotCount).toBe(1);
    expect(result.actionableLots.map((lot) => lot.skuCode)).toEqual(["SKU-2"]);
    expect(result.excludedHeldOrExpiredLotCount).toBe(2);
    expect(result.excludedLots.map((lot) => lot.skuCode)).toEqual(["SKU-3", "SKU-4"]);
  });

  it("builds DST-safe continuous daily flows and measures history span in warehouse timezone", () => {
    const now = new Date("2026-10-26T10:00:00.000Z"); // right after Europe/Kyiv fall-back DST
    const series = buildContinuousDailyFlowSeries(
      7,
      "Europe/Kyiv",
      now,
      [
        {
          day: "2026-10-25",
          inboundQuantity: 10,
          outboundQuantity: 4,
          returnToSupplierQuantity: 2,
        },
      ],
      "piece",
    );

    expect(series.points).toHaveLength(7);
    expect(series.points[6]?.isPartialCurrentDay).toBe(true);
    expect(series.points[5]?.inboundSupplierReceiptQuantity).toBe(10);
    expect(series.points[5]?.quarantineReturnToSupplierQuantity).toBe(2);
    expect(series.points[0]?.inboundSupplierReceiptQuantity).toBe(0);

    const history = computeHistorySpanDays(
      new Date("2026-10-16T08:00:00.000Z"),
      30,
      30,
      "Europe/Kyiv",
      now,
    );
    expect(history.recordedCalendarDays).toBe(11);
    expect(history.isShortForPeriod).toBe(true);
    expect(history.isShortForDeadStock).toBe(true);
  });

  it("computes cycle-count accuracy with Unmatched Finding penalty and un-netted shrinkage vs surplus", () => {
    const emptyAcc = computeCycleCountAccuracy({
      completedTaskCount: 0,
      exactMatchTaskCount: 0,
      unmatchedFindingTaskCount: 0,
      pendingReviewCount: 2,
      excludedCancelledTaskCount: 0,
      excludedRejectedAttemptCount: 0,
    });
    expect(emptyAcc.accuracyPercent).toBeNull();

    const acc = computeCycleCountAccuracy({
      completedTaskCount: 4,
      exactMatchTaskCount: 3,
      unmatchedFindingTaskCount: 1,
      pendingReviewCount: 1,
      excludedCancelledTaskCount: 2,
      excludedRejectedAttemptCount: 1,
    });
    expect(acc.accuracyPercent).toBe(75);
    expect(acc.varianceOrUnmatchedTaskCount).toBe(1);
    expect(acc.unmatchedFindingTaskCount).toBe(1);
    expect(acc.pendingReviewCount).toBe(1);
    expect(acc.excludedCancelledTaskCount).toBe(2);
    expect(acc.excludedRejectedAttemptCount).toBe(1);

    const shrinkage = summarizeShrinkageAndSurplus([
      {
        reasonCode: "opening_balance",
        movementKind: "adjustment",
        quantity: 100,
        isLoss: false,
      },
      {
        reasonCode: "quarantine_scrap",
        movementKind: "adjustment",
        quantity: 5,
        isLoss: true,
      },
      {
        reasonCode: "cycle_count_variance",
        movementKind: "adjustment",
        quantity: 4,
        isLoss: true,
      },
      {
        reasonCode: "found_stock",
        movementKind: "adjustment",
        quantity: 7,
        isLoss: false,
      },
    ]);

    expect(shrinkage.totalWriteOffQuantity).toBe(9);
    expect(shrinkage.quarantineScrapQuantity).toBe(5);
    expect(shrinkage.otherWriteOffQuantity).toBe(4);
    expect(shrinkage.totalSurplusQuantity).toBe(7);
    expect(shrinkage.excludedOpeningBalanceQuantity).toBe(100);
  });
});
