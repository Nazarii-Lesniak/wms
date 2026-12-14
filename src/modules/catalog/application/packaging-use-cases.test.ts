import { describe, expect, it } from "vitest";
import { ok } from "@/shared/errors";
import { createInMemoryStoragePort } from "@/shared/storage";
import { CATALOG_ERROR_REASONS } from "../domain";
import { createPackagingUseCases } from "./packaging-use-cases";
import { type CatalogAppPorts, noopCatalogUsageProvider } from "./ports";

const WAREHOUSE_ID = "0194f0b0-0000-7000-8000-000000000001";
const USER_ID = "0194f0b0-0000-7000-8000-000000000002";

function buildPorts(overrides?: Partial<CatalogAppPorts>): CatalogAppPorts {
  return {
    generateId: () => "0194f0b0-0000-7000-8000-000000000099",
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
        trackBatches: false,
        requiresExpiry: false,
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
      insertPackaging: async (_tx, input) => ({
        id: input.id,
        warehouseId: input.warehouseId,
        skuId: input.skuId,
        tierName: input.tierName,
        baseUomMultiplier: input.baseUomMultiplier,
        barcode: input.barcode,
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      updatePackaging: async () => null,
      updatePackagingActiveState: async () => null,
      deletePackaging: async () => false,
    },
    batches: {
      listBySku: async () => [],
      findByIdInTxForUpdate: async () => null,
      existsByBatchNumberInTx: async () => false,
      insertBatch: async () => {
        throw new Error("unused");
      },
      updateBatchDates: async () => null,
      updateHoldState: async () => null,
      deleteBatch: async () => false,
    },
    batchHoldEvents: {
      listByBatch: async () => [],
      hasHoldHistory: async () => false,
      insertEvent: async () => {
        throw new Error("unused");
      },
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

describe("T9: SKU Packaging conversion and barcode registry use cases", () => {
  it("blocks adding a new packaging tier when parent SKU is inactive (AC-08)", async () => {
    const base = buildPorts();
    const ports = buildPorts({
      skus: {
        ...base.skus,
        findByIdInTx: async () => {
          const existing = await base.skus.findByIdInTx({}, WAREHOUSE_ID, "sku-1");
          return existing ? { ...existing, isActive: false } : null;
        },
      },
    });
    const result = await createPackagingUseCases(ports).createSkuPackaging(
      USER_ID,
      WAREHOUSE_ID,
      "sku-1",
      {
        tierName: "Box",
        baseUomMultiplier: 12,
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.details?.reason).toBe(CATALOG_ERROR_REASONS.PARENT_SKU_INACTIVE);
    }
  });

  it("blocks Bin canonical address collisions and post-use multiplier or delete mutations (AC-08, AC-11b)", async () => {
    const base = buildPorts();
    const binCollisionPorts = buildPorts({
      hasBinCanonicalAddressInTx: async () => true,
    });
    const binResult = await createPackagingUseCases(binCollisionPorts).createSkuPackaging(
      USER_ID,
      WAREHOUSE_ID,
      "sku-1",
      {
        tierName: "Case",
        baseUomMultiplier: 24,
        barcode: "4820000000123",
      },
    );
    expect(binResult.ok).toBe(false);
    if (!binResult.ok) {
      expect(binResult.error.details?.reason).toBe(CATALOG_ERROR_REASONS.BARCODE_BIN_COLLISION);
    }

    const usedPorts = buildPorts({
      usageProvider: {
        ...noopCatalogUsageProvider,
        inspectPackagingUsage: async () => ({
          hasStockOrLedgerReferences: true,
          hasDocumentReferences: false,
        }),
      },
      packaging: {
        ...base.packaging,
        findByIdInTxForUpdate: async () => ({
          id: "pkg-1",
          warehouseId: WAREHOUSE_ID,
          skuId: "sku-1",
          tierName: "Box",
          baseUomMultiplier: 12,
          barcode: null,
          weightKg: null,
          lengthCm: null,
          widthCm: null,
          heightCm: null,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    });

    const multFail = await createPackagingUseCases(usedPorts).updateSkuPackaging(
      USER_ID,
      WAREHOUSE_ID,
      "pkg-1",
      {
        tierName: "Box",
        baseUomMultiplier: 24,
      },
    );
    expect(multFail.ok).toBe(false);
    if (!multFail.ok) {
      expect(multFail.error.details?.reason).toBe(
        CATALOG_ERROR_REASONS.PACKAGING_MULTIPLIER_IMMUTABLE,
      );
    }

    const deleteFail = await createPackagingUseCases(usedPorts).deleteSkuPackaging(
      USER_ID,
      WAREHOUSE_ID,
      "pkg-1",
    );
    expect(deleteFail.ok).toBe(false);
    if (!deleteFail.ok) {
      expect(deleteFail.error.details?.reason).toBe(CATALOG_ERROR_REASONS.PACKAGING_REFERENCED);
    }
  });
});
