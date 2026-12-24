import { describe, expect, it } from "vitest";
import {
  redactInventoryLedgerForRole,
  redactInventoryQuantsForRole,
  settleAuditDiscrepancyInTxUseCase,
} from "./audit-settlement";

describe("T6: inventory audit settlement facade and Inventory Auditor redaction", () => {
  it("redacts Stock Quant and Stock Ledger quantities for active Inventory Auditor sessions", () => {
    const quants = [
      {
        id: "q-1",
        skuCode: "SKU-1",
        quantityOnHand: 12,
        quantityAllocated: 4,
        quantityExpected: 2,
      },
    ];
    const redactedQuants = redactInventoryQuantsForRole("inventory_auditor", quants);
    expect(redactedQuants[0]).toMatchObject({
      id: "q-1",
      redacted: true,
      quantityOnHand: null,
      quantityAllocated: null,
      quantityExpected: null,
    });

    const supervisorQuants = redactInventoryQuantsForRole("warehouse_manager", quants);
    expect(supervisorQuants[0]?.quantityOnHand).toBe(12);

    const ledger = [{ id: "l-1", quantity: 5 }];
    expect(redactInventoryLedgerForRole("inventory_auditor", ledger)[0]).toMatchObject({
      id: "l-1",
      redacted: true,
      quantity: null,
    });
  });

  it("blocks settlement when live on_hand drifted since count submission", async () => {
    const result = await settleAuditDiscrepancyInTxUseCase(
      {
        lockWarehouseForUpdate: async () => ({ id: "wh-1", isSandbox: false }),
        lockBinForUpdate: async () => ({
          id: "bin-1",
          warehouseId: "wh-1",
          zoneType: "storage",
          isActive: true,
          isFrozen: true,
        }),
        findQuarantineBinForUpdate: async () => null,
        ensureAndLockQuantsInTx: async () => [
          {
            id: "q-1",
            warehouseId: "wh-1",
            locationType: "bin",
            locationId: "bin-1",
            skuId: "sku-1",
            batchId: null,
            qualityStatus: "good",
            quantityOnHand: 9,
            quantityAllocated: 0,
            quantityExpected: 0,
            earliestReceiptAt: new Date("2026-12-20T00:00:00Z"),
          },
        ],
        updateQuantBalancesInTx: async () => {
          throw new Error("should not mutate");
        },
        insertLedgerEntryInTx: async () => {
          throw new Error("should not mutate");
        },
        generateId: () => "id-1",
        now: () => new Date("2026-12-23T10:00:00Z"),
      },
      {
        warehouseId: "wh-1",
        binId: "bin-1",
        actorUserId: "sup-1",
        discrepancyAdjustmentId: "adj-1",
        warehouseLocalDateIso: "2026-12-23",
        lines: [
          {
            skuId: "sku-1",
            batchId: null,
            qualityStatus: "good",
            expectedQuantity: 10,
            countedQuantity: 8,
            isBatchOnHold: false,
            batchExpiryDateIso: null,
            targetQuarantineBinId: null,
          },
        ],
        findings: [],
      },
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", details: { rule: "stale_on_hand_baseline" } },
    });
  });

  it("blocks write-off or reclassification that would drop good on_hand below allocated", async () => {
    const result = await settleAuditDiscrepancyInTxUseCase(
      {
        lockWarehouseForUpdate: async () => ({ id: "wh-1", isSandbox: false }),
        lockBinForUpdate: async () => ({
          id: "bin-1",
          warehouseId: "wh-1",
          zoneType: "storage",
          isActive: true,
          isFrozen: true,
        }),
        findQuarantineBinForUpdate: async () => null,
        ensureAndLockQuantsInTx: async () => [
          {
            id: "q-1",
            warehouseId: "wh-1",
            locationType: "bin",
            locationId: "bin-1",
            skuId: "sku-1",
            batchId: null,
            qualityStatus: "good",
            quantityOnHand: 10,
            quantityAllocated: 9,
            quantityExpected: 0,
            earliestReceiptAt: new Date("2026-12-20T00:00:00Z"),
          },
        ],
        updateQuantBalancesInTx: async () => {
          throw new Error("should not mutate");
        },
        insertLedgerEntryInTx: async () => {
          throw new Error("should not mutate");
        },
        generateId: () => "id-1",
        now: () => new Date("2026-12-23T10:00:00Z"),
      },
      {
        warehouseId: "wh-1",
        binId: "bin-1",
        actorUserId: "sup-1",
        discrepancyAdjustmentId: "adj-1",
        warehouseLocalDateIso: "2026-12-23",
        lines: [
          {
            skuId: "sku-1",
            batchId: null,
            qualityStatus: "good",
            expectedQuantity: 10,
            countedQuantity: 8,
            isBatchOnHold: false,
            batchExpiryDateIso: null,
            targetQuarantineBinId: null,
          },
        ],
        findings: [],
      },
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_STOCK", details: { rule: "allocated_stock_protected" } },
    });
  });
});
