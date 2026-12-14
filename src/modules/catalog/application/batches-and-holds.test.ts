import { describe, expect, it } from "vitest";
import { ok } from "@/shared/errors";
import { createInMemoryStoragePort } from "@/shared/storage";
import { CATALOG_ERROR_REASONS } from "../domain";
import { createBatchHoldUseCases } from "./batch-holds-use-cases";
import { createBatchUseCases } from "./batches-use-cases";
import { type CatalogAppPorts, noopCatalogUsageProvider } from "./ports";

const WAREHOUSE_ID = "0194f0b0-0000-7000-8000-000000000001";
const USER_ID = "0194f0b0-0000-7000-8000-000000000002";

function buildPorts(overrides?: Partial<CatalogAppPorts>): CatalogAppPorts {
  return {
    generateId: () => "0194f0b0-0000-7000-8000-000000000077",
    runInTransaction: async (work) => work({}),
    requireWarehouseMember: async () =>
      ok({ warehouseId: WAREHOUSE_ID, activeRole: "wms_operator", isSandbox: false }),
    lockWarehouseForUpdate: async () => ({ id: WAREHOUSE_ID, isSandbox: false }),
    hasBinCanonicalAddressInTx: async () => false,
    usageProvider: noopCatalogUsageProvider,
    storage: createInMemoryStoragePort(),
    uploadRateLimit: {
      consumeUploadAttempt: async () => ({
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: 15,
      }),
    },
    categories: {
      listByWarehouse: async () => [],
      findByIdInTx: async () => null,
      findByIdInTxForUpdate: async () => null,
      existsByNameCaseInsensitiveInTx: async () => false,
      countSkusInCategoryInTx: async () => 0,
      insertCategory: async () => {
        throw new Error("unused");
      },
      updateCategoryName: async () => null,
      updateCategoryActiveState: async () => null,
      deleteCategory: async () => false,
    },
    skus: {
      listDirectory: async () => ({ items: [], hasNext: false, hasPrev: false, nextCursor: null }),
      findByIdReadOnly: async () => null,
      findByIdInTx: async () => ({
        id: "sku-1",
        warehouseId: WAREHOUSE_ID,
        categoryId: null,
        skuCode: "SKU-001",
        name: "Widget",
        description: null,
        baseUom: "piece",
        barcode: null,
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
        trackBatches: true,
        requiresExpiry: true,
        thumbnailKey: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      findByIdInTxForUpdate: async () => null,
      countActiveSkusReadOnly: async () => 0,
      countActiveSkusInTx: async () => 0,
      existsBySkuCodeInTx: async () => false,
      existsCatalogBarcodeInTx: async () => false,
      getChildCountsInTx: async () => ({ packagingCount: 0, batchCount: 0 }),
      insertSku: async () => {
        throw new Error("unused");
      },
      updateSku: async () => null,
      updateSkuActiveState: async () => null,
      deleteSku: async () => false,
    },
    packaging: {
      listBySku: async () => [],
      findByIdInTxForUpdate: async () => null,
      existsTierNameCaseInsensitiveInTx: async () => false,
      insertPackaging: async () => {
        throw new Error("unused");
      },
      updatePackaging: async () => null,
      updatePackagingActiveState: async () => null,
      deletePackaging: async () => false,
    },
    batches: {
      listBySku: async () => [],
      findByIdInTxForUpdate: async () => ({
        id: "batch-1",
        warehouseId: WAREHOUSE_ID,
        skuId: "sku-1",
        batchNumber: "LOT-2026-01",
        manufacturedDate: "2026-12-01",
        expiryDate: "2027-12-01",
        isHeld: false,
        currentHoldReasonCode: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      existsByBatchNumberInTx: async () => false,
      insertBatch: async (_tx, input) => ({
        id: input.id,
        warehouseId: input.warehouseId,
        skuId: input.skuId,
        batchNumber: input.batchNumber,
        manufacturedDate: input.manufacturedDate,
        expiryDate: input.expiryDate,
        isHeld: false,
        currentHoldReasonCode: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      updateBatchDates: async (_tx, _wh, _id, input) => ({
        id: "batch-1",
        warehouseId: WAREHOUSE_ID,
        skuId: "sku-1",
        batchNumber: "LOT-2026-01",
        manufacturedDate: input.manufacturedDate,
        expiryDate: input.expiryDate,
        isHeld: false,
        currentHoldReasonCode: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      updateHoldState: async (_tx, _wh, _id, input) => ({
        id: "batch-1",
        warehouseId: WAREHOUSE_ID,
        skuId: "sku-1",
        batchNumber: "LOT-2026-01",
        manufacturedDate: "2026-12-01",
        expiryDate: "2027-12-01",
        isHeld: input.isHeld,
        currentHoldReasonCode: input.currentHoldReasonCode,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      deleteBatch: async () => true,
    },
    batchHoldEvents: {
      listByBatch: async () => [],
      hasHoldHistory: async () => false,
      insertEvent: async (_tx, input) => ({
        id: input.id,
        warehouseId: input.warehouseId,
        batchId: input.batchId,
        actorUserId: input.actorUserId,
        actorDisplayName: "Supervisor",
        action: input.action,
        reasonCode: input.reasonCode,
        note: input.note,
        createdAt: new Date(),
      }),
    },
    partners: {
      listDirectory: async () => ({ items: [], hasNext: false, hasPrev: false, nextCursor: null }),
      findByIdInTxForUpdate: async () => null,
      existsByPartnerCodeInTx: async () => false,
      insertPartner: async () => {
        throw new Error("unused");
      },
      updatePartner: async () => null,
      updatePartnerActiveState: async () => null,
      deletePartner: async () => false,
    },
    ...overrides,
  };
}

describe("T10: Batch registration and Supervisor Batch Hold use cases", () => {
  it("requires expiry date when SKU requires_expiry is enabled and blocks post-hold edits/deletes (AC-09, AC-09b)", async () => {
    const missingExpiry = await createBatchUseCases(buildPorts()).createBatch(
      USER_ID,
      WAREHOUSE_ID,
      "sku-1",
      {
        batchNumber: "lot-01",
        manufacturedDate: "2026-12-01",
        expiryDate: null,
      },
    );
    expect(missingExpiry.ok).toBe(false);
    if (!missingExpiry.ok) {
      expect(missingExpiry.error.details?.reason).toBe(CATALOG_ERROR_REASONS.BATCH_EXPIRY_REQUIRED);
    }

    const base = buildPorts();
    const withHoldHistoryPorts = buildPorts({
      batchHoldEvents: {
        ...base.batchHoldEvents,
        hasHoldHistory: async () => true,
      },
    });
    const deleteBlocked = await createBatchUseCases(withHoldHistoryPorts).deleteBatch(
      USER_ID,
      WAREHOUSE_ID,
      "batch-1",
    );
    expect(deleteBlocked.ok).toBe(false);
    if (!deleteBlocked.ok) {
      expect(deleteBlocked.error.details?.reason).toBe(
        CATALOG_ERROR_REASONS.BATCH_POST_USE_IMMUTABLE,
      );
    }
  });

  it("enforces Supervisor-only Batch Hold, rejects same-state transitions, and surfaces affected counts (AC-10, AC-10b, AC-13)", async () => {
    const operatorDenied = await createBatchHoldUseCases(buildPorts()).placeBatchHold(
      USER_ID,
      WAREHOUSE_ID,
      "batch-1",
      {
        reasonCode: "quality_contamination_hold",
        note: "Inspection",
      },
    );
    expect(operatorDenied.ok).toBe(false);
    if (!operatorDenied.ok) {
      expect(operatorDenied.error.code).toBe("FORBIDDEN");
    }

    const supervisorPorts = buildPorts({
      requireWarehouseMember: async () =>
        ok({ warehouseId: WAREHOUSE_ID, activeRole: "warehouse_manager", isSandbox: false }),
      usageProvider: {
        ...noopCatalogUsageProvider,
        inspectBatchUsage: async () => ({
          hasStockOrLedgerReferences: true,
          hasDocumentReferences: true,
          activeAllocationsCount: 2,
          openPickingTasksCount: 1,
        }),
      },
    });
    const holdOk = await createBatchHoldUseCases(supervisorPorts).placeBatchHold(
      USER_ID,
      WAREHOUSE_ID,
      "batch-1",
      {
        reasonCode: "quality_contamination_hold",
        note: "Moisture found",
      },
    );
    expect(holdOk.ok).toBe(true);
    if (holdOk.ok) {
      expect(holdOk.value.batch.isHeld).toBe(true);
      expect(holdOk.value.affectedActiveAllocationsCount).toBe(2);
      expect(holdOk.value.openPickingTasksCount).toBe(1);
    }

    const baseSup = buildPorts({
      requireWarehouseMember: async () =>
        ok({ warehouseId: WAREHOUSE_ID, activeRole: "warehouse_manager", isSandbox: false }),
    });
    const alreadyHeldPorts = buildPorts({
      requireWarehouseMember: async () =>
        ok({ warehouseId: WAREHOUSE_ID, activeRole: "warehouse_manager", isSandbox: false }),
      batches: {
        ...baseSup.batches,
        findByIdInTxForUpdate: async () => ({
          id: "batch-1",
          warehouseId: WAREHOUSE_ID,
          skuId: "sku-1",
          batchNumber: "LOT-2026-01",
          manufacturedDate: null,
          expiryDate: null,
          isHeld: true,
          currentHoldReasonCode: "supplier_recall",
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    });
    const duplicateHold = await createBatchHoldUseCases(alreadyHeldPorts).placeBatchHold(
      USER_ID,
      WAREHOUSE_ID,
      "batch-1",
      {
        reasonCode: "supplier_recall",
      },
    );
    expect(duplicateHold.ok).toBe(false);
    if (!duplicateHold.ok) {
      expect(duplicateHold.error.details?.reason).toBe(CATALOG_ERROR_REASONS.BATCH_ALREADY_HELD);
    }
  });
});
