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
        zoneName: "Storage A",
        activeBinsCount: 4,
        occupiedBinsCount: 3,
        frozenBinsCount: 1,
      },
      {
        zoneId: "z2",
        zoneCode: "EMPTY",
        zoneName: "Empty Storage",
        activeBinsCount: 0,
        occupiedBinsCount: 0,
        frozenBinsCount: 0,
      },
    ]);

    expect(zones[0]?.fillRatePercent).toBe(75);
    expect(zones[1]?.fillRatePercent).toBeNull();
  });

  it("computes Pareto 80/95 ABC classification with deterministic skuCode tie-break and zero-volume guard", () => {
    const emptyAbc = computeAbcClassification([], 4);
    expect(emptyAbc.hasShippedVolume).toBe(false);
    expect(emptyAbc.items).toEqual([]);
    expect(emptyAbc.zeroVolumeActiveSkusCount).toBe(4);

    const abc = computeAbcClassification(
      [
        { skuId: "s2", skuCode: "SKU-B", skuName: "B", shippedQuantity: 40 },
        { skuId: "s1", skuCode: "SKU-A", skuName: "A", shippedQuantity: 40 },
        { skuId: "s3", skuCode: "SKU-C", skuName: "C", shippedQuantity: 15 },
        { skuId: "s4", skuCode: "SKU-D", skuName: "D", shippedQuantity: 5 },
      ],
      2,
    );
    expect(abc.hasShippedVolume).toBe(true);
    expect(abc.zeroVolumeActiveSkusCount).toBe(2);
    expect(abc.items.map((item) => [item.skuCode, item.abcClass])).toEqual([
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
          hadOutboundInWindow: false,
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
          hadOutboundInWindow: false,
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
          hadOutboundInWindow: false,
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
          hadOutboundInWindow: false,
        },
      ],
      30,
      "Europe/Kyiv",
      now,
    );

    expect(result.actionableCount).toBe(1);
    expect(result.actionableLots.map((lot) => lot.skuCode)).toEqual(["SKU-2"]);
    expect(result.heldOrExpiredCount).toBe(2);
    expect(result.heldOrExpiredLots.map((lot) => lot.skuCode)).toEqual(["SKU-3", "SKU-4"]);
  });

  it("builds DST-safe continuous daily flows and measures history span in warehouse timezone", () => {
    const now = new Date("2026-10-26T10:00:00.000Z"); // right after Europe/Kyiv fall-back DST
    const series = buildContinuousDailyFlowSeries(7, "Europe/Kyiv", now, [
      { day: "2026-10-25", inboundQuantity: 10, outboundQuantity: 4, returnToSupplierQuantity: 2 },
    ]);

    expect(series.days).toHaveLength(7);
    expect(series.days[6]?.isPartialToday).toBe(true);
    expect(series.days[5]?.inboundQuantity).toBe(10);
    expect(series.days[5]?.returnToSupplierQuantity).toBe(2);
    expect(series.days[0]?.inboundQuantity).toBe(0);

    const history = computeHistorySpanDays(
      new Date("2026-10-16T08:00:00.000Z"),
      30,
      "Europe/Kyiv",
      now,
    );
    expect(history.recordedDays).toBe(11);
    expect(history.isShortHistory).toBe(true);
  });

  it("computes cycle-count accuracy with Unmatched Finding penalty and un-netted shrinkage vs surplus", () => {
    const emptyAcc = computeCycleCountAccuracy({
      completedTasksCount: 0,
      accurateTasksCount: 0,
      pendingReviewCount: 2,
      selfApprovedCount: 0,
    });
    expect(emptyAcc.accuracyPercent).toBeNull();

    const acc = computeCycleCountAccuracy({
      completedTasksCount: 4,
      accurateTasksCount: 3,
      pendingReviewCount: 1,
      selfApprovedCount: 2,
    });
    expect(acc.accuracyPercent).toBe(75);
    expect(acc.pendingReviewCount).toBe(1);
    expect(acc.selfApprovedCount).toBe(2);

    const shrinkage = summarizeShrinkageAndSurplus([
      {
        reasonCode: "opening_balance",
        movementKind: "opening_balance",
        quantity: 100,
        isLoss: false,
        isSelfApproved: false,
      },
      {
        reasonCode: "write_off_scrap",
        movementKind: "quarantine_scrap",
        quantity: 5,
        isLoss: true,
        isSelfApproved: true,
      },
      {
        reasonCode: "cycle_count_loss",
        movementKind: "audit_adjustment",
        quantity: 4,
        isLoss: true,
        isSelfApproved: true,
      },
      {
        reasonCode: "cycle_count_surplus",
        movementKind: "audit_adjustment",
        quantity: 7,
        isLoss: false,
        isSelfApproved: true,
      },
    ]);

    expect(shrinkage.totalWriteOffQuantity).toBe(9);
    expect(shrinkage.quarantineWriteOffQuantity).toBe(5);
    expect(shrinkage.totalSurplusQuantity).toBe(7);
    expect(shrinkage.selfApprovedCount).toBe(3);
  });
});
