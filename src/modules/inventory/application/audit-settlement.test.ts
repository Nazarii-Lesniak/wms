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

  it("tracks mutable quant balances across Step 2 write-offs and Step 3 findings without stale overwrite (F-02)", async () => {
    const quantBalances = new Map<string, number>([
      ["q-storage-good", 10],
      ["q-quarantine-defect", 0],
    ]);
    let nextLedgerIdx = 1;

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
        findQuarantineBinForUpdate: async () => ({
          id: "q-bin-1",
          warehouseId: "wh-1",
          zoneType: "quarantine",
          isActive: true,
          isFrozen: false,
        }),
        ensureAndLockQuantsInTx: async () => [
          {
            id: "q-storage-good",
            warehouseId: "wh-1",
            locationType: "bin",
            locationId: "bin-1",
            skuId: "sku-1",
            batchId: "batch-1",
            qualityStatus: "good",
            quantityOnHand: 10,
            quantityAllocated: 0,
            quantityExpected: 0,
            earliestReceiptAt: new Date("2026-12-20T00:00:00Z"),
          },
          {
            id: "q-quarantine-defect",
            warehouseId: "wh-1",
            locationType: "bin",
            locationId: "q-bin-1",
            skuId: "sku-1",
            batchId: "batch-1",
            qualityStatus: "defect",
            quantityOnHand: 0,
            quantityAllocated: 0,
            quantityExpected: 0,
            earliestReceiptAt: null,
          },
        ],
        updateQuantBalancesInTx: async (_tx, _wh, quantId, balances) => {
          quantBalances.set(quantId, balances.quantityOnHand);
          return {
            id: quantId,
            warehouseId: "wh-1",
            locationType: "bin",
            locationId: quantId === "q-storage-good" ? "bin-1" : "q-bin-1",
            skuId: "sku-1",
            batchId: "batch-1",
            qualityStatus: quantId === "q-storage-good" ? "good" : "defect",
            quantityOnHand: balances.quantityOnHand,
            quantityAllocated: balances.quantityAllocated,
            quantityExpected: balances.quantityExpected,
            earliestReceiptAt: balances.earliestReceiptAt,
          };
        },
        insertLedgerEntryInTx: async () => ({ id: `led-${nextLedgerIdx++}` }),
        generateId: () => `id-${nextLedgerIdx}`,
        now: () => new Date("2026-12-23T10:00:00Z"),
      },
      {
        warehouseId: "wh-1",
        binId: "bin-1",
        actorUserId: "sup-1",
        discrepancyAdjustmentId: "adj-1",
        warehouseLocalDateIso: "2026-12-23",
        defaultQuarantineBinId: "q-bin-1",
        lines: [
          {
            skuId: "sku-1",
            batchId: "batch-1",
            qualityStatus: "good",
            expectedQuantity: 10,
            countedQuantity: 6,
            isBatchOnHold: false,
            batchExpiryDateIso: null,
            targetQuarantineBinId: null,
          },
        ],
        findings: [
          {
            findingKind: "defect_in_storage",
            linkedSkuId: "sku-1",
            linkedBatchId: "batch-1",
            quantity: 2,
            isBatchOnHold: false,
            batchExpiryDateIso: null,
            targetQuarantineBinId: null,
          },
          {
            findingKind: "defect_in_storage",
            linkedSkuId: "sku-1",
            linkedBatchId: "batch-1",
            quantity: 1,
            isBatchOnHold: false,
            batchExpiryDateIso: null,
            targetQuarantineBinId: null,
          },
        ],
      },
    );

    expect(result.ok).toBe(true);
    // 10 - 4 (write-off) - 2 (reclass #1) - 1 (reclass #2) = 3
    expect(quantBalances.get("q-storage-good")).toBe(3);
    // 0 + 2 + 1 = 3
    expect(quantBalances.get("q-quarantine-defect")).toBe(3);
  });

  it("routes expired or held unknown_batch findings to Quarantine with qualityStatus=quarantine (F-03)", async () => {
    const ledgerEntries: Array<{ toLocationId: string | null; qualityStatus: string }> = [];

    const missingBinResult = await settleAuditDiscrepancyInTxUseCase(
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
        ensureAndLockQuantsInTx: async () => [],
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
        defaultQuarantineBinId: null,
        lines: [],
        findings: [
          {
            findingKind: "unknown_batch",
            linkedSkuId: "sku-1",
            linkedBatchId: "batch-exp",
            quantity: 4,
            isBatchOnHold: false,
            batchExpiryDateIso: "2026-12-23",
            targetQuarantineBinId: null,
          },
        ],
      },
    );

    expect(missingBinResult).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", details: { rule: "missing_quarantine_bin" } },
    });

    const routedResult = await settleAuditDiscrepancyInTxUseCase(
      {
        lockWarehouseForUpdate: async () => ({ id: "wh-1", isSandbox: false }),
        lockBinForUpdate: async () => ({
          id: "bin-1",
          warehouseId: "wh-1",
          zoneType: "storage",
          isActive: true,
          isFrozen: true,
        }),
        findQuarantineBinForUpdate: async () => ({
          id: "q-bin-1",
          warehouseId: "wh-1",
          zoneType: "quarantine",
          isActive: true,
          isFrozen: false,
        }),
        ensureAndLockQuantsInTx: async () => [
          {
            id: "q-quarantine",
            warehouseId: "wh-1",
            locationType: "bin",
            locationId: "q-bin-1",
            skuId: "sku-1",
            batchId: "batch-held",
            qualityStatus: "quarantine",
            quantityOnHand: 0,
            quantityAllocated: 0,
            quantityExpected: 0,
            earliestReceiptAt: null,
          },
        ],
        updateQuantBalancesInTx: async (_tx, _wh, quantId, balances) => ({
          id: quantId,
          warehouseId: "wh-1",
          locationType: "bin",
          locationId: "q-bin-1",
          skuId: "sku-1",
          batchId: "batch-held",
          qualityStatus: "quarantine",
          quantityOnHand: balances.quantityOnHand,
          quantityAllocated: balances.quantityAllocated,
          quantityExpected: balances.quantityExpected,
          earliestReceiptAt: balances.earliestReceiptAt,
        }),
        insertLedgerEntryInTx: async (_tx, entry) => {
          ledgerEntries.push({
            toLocationId: entry.toLocationId,
            qualityStatus: entry.qualityStatus,
          });
          return { id: "led-1" };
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
        defaultQuarantineBinId: "q-bin-1",
        lines: [],
        findings: [
          {
            findingKind: "inactive_or_unlisted_sku",
            linkedSkuId: "sku-1",
            linkedBatchId: "batch-held",
            quantity: 3,
            isBatchOnHold: true,
            batchExpiryDateIso: null,
            targetQuarantineBinId: null,
          },
        ],
      },
    );

    expect(routedResult.ok).toBe(true);
    expect(ledgerEntries).toEqual([{ toLocationId: "q-bin-1", qualityStatus: "quarantine" }]);
  });
});
