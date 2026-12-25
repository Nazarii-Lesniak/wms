import { beforeEach, describe, expect, it, vi } from "vitest";

const executeMock = vi.fn();

vi.mock("@/shared/db/client", () => ({
  getDatabase: () => ({
    execute: executeMock,
  }),
}));

import {
  getAdjustmentReasonTotals,
  getDailyExternalFlowBuckets,
  getDeadStockCandidateLots,
  getDispatchedVolumeBySku,
  getEarliestLedgerEntryAt,
  getOverviewStockSummary,
  getStorageBinPositiveStockIds,
} from "../index";

describe("T8: inventory read-only analytics projection facade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exports all 7 analytics projection helpers", () => {
    expect(typeof getOverviewStockSummary).toBe("function");
    expect(typeof getEarliestLedgerEntryAt).toBe("function");
    expect(typeof getStorageBinPositiveStockIds).toBe("function");
    expect(typeof getDispatchedVolumeBySku).toBe("function");
    expect(typeof getDeadStockCandidateLots).toBe("function");
    expect(typeof getDailyExternalFlowBuckets).toBe("function");
    expect(typeof getAdjustmentReasonTotals).toBe("function");
  });

  it("parses overview stock summary, earliest ledger timestamp, and positive bin IDs", async () => {
    executeMock
      .mockResolvedValueOnce({
        rows: [{ stocked_skus: "24", occupied_bins: "18", quarantine_lots: "1" }],
      })
      .mockResolvedValueOnce({ rows: [{ earliest_at: null }] })
      .mockResolvedValueOnce({ rows: [{ bin_id: "bin-1" }, { bin_id: "bin-2" }] });

    const summary = await getOverviewStockSummary("wh-1");
    expect(summary).toEqual({
      stockedActiveSkusCount: 24,
      occupiedBinsCount: 18,
      quarantineLotsCount: 1,
    });

    const earliest = await getEarliestLedgerEntryAt("wh-1");
    expect(earliest).toBeNull();

    const binIds = await getStorageBinPositiveStockIds("wh-1");
    expect(binIds).toEqual(["bin-1", "bin-2"]);
  });

  it("maps dispatched volume, dead stock candidates, daily external flows, and adjustment totals", async () => {
    const fromUtc = new Date("2026-11-25T00:00:00.000Z");
    const toUtc = new Date("2026-12-25T23:59:59.999Z");

    executeMock
      .mockResolvedValueOnce({
        rows: [{ sku_id: "s1", sku_code: "SBX-001", sku_name: "Item 1", shipped_quantity: "42" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            sku_id: "s2",
            sku_code: "SBX-002",
            sku_name: "Item 2",
            base_uom: "piece",
            batch_id: null,
            batch_code: null,
            bin_id: "b1",
            canonical_address: "STG-01-01-1-A",
            quantity_on_hand: "10",
            earliest_receipt_at: "2026-09-20T10:00:00.000Z",
            is_batch_hold: false,
            expiry_date: null,
            had_outbound_in_window: false,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            day: "2026-12-24",
            inbound_quantity: "30",
            outbound_quantity: "12",
            return_to_supplier_quantity: "4",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            reason_code: "quarantine_scrap",
            movement_kind: "adjustment",
            is_loss: true,
            quantity: "5",
          },
        ],
      });

    const dispatched = await getDispatchedVolumeBySku("wh-1", {
      baseUom: "piece",
      fromUtc,
      toUtc,
    });
    expect(dispatched).toEqual([
      { skuId: "s1", skuCode: "SBX-001", skuName: "Item 1", shippedQuantity: 42 },
    ]);

    const deadStock = await getDeadStockCandidateLots("wh-1", {
      thresholdFromUtc: fromUtc,
      thresholdToUtc: toUtc,
    });
    expect(deadStock).toHaveLength(1);
    expect(deadStock[0]?.earliestReceiptAt).toBeInstanceOf(Date);
    expect(deadStock[0]?.hadOutboundInWindow).toBe(false);

    const flows = await getDailyExternalFlowBuckets("wh-1", {
      baseUom: "piece",
      timezone: "Europe/Kyiv",
      fromUtc,
      toUtc,
    });
    expect(flows).toEqual([
      {
        day: "2026-12-24",
        inboundQuantity: 30,
        outboundQuantity: 12,
        returnToSupplierQuantity: 4,
      },
    ]);

    const adjustments = await getAdjustmentReasonTotals("wh-1", {
      baseUom: "piece",
      fromUtc,
      toUtc,
    });
    expect(adjustments).toEqual([
      {
        reasonCode: "quarantine_scrap",
        movementKind: "adjustment",
        isLoss: true,
        quantity: 5,
      },
    ]);
  });
});
