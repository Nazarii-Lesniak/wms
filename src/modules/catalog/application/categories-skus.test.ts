import { describe, expect, it } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";
import { createInMemoryStoragePort } from "@/shared/storage";
import { CATALOG_ERROR_REASONS } from "../domain";
import { createCategoryUseCases } from "./categories-use-cases";
import { type CatalogAppPorts, noopCatalogUsageProvider } from "./ports";
import { createSkuUseCases } from "./skus-use-cases";

const WAREHOUSE_ID = "0194f0b0-0000-7000-8000-000000000001";
const USER_ID = "0194f0b0-0000-7000-8000-000000000002";
const VALID_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function buildMockPorts(overrides?: Partial<CatalogAppPorts>): {
  readonly ports: CatalogAppPorts;
  readonly storage: ReturnType<typeof createInMemoryStoragePort>;
} {
  const storage = createInMemoryStoragePort();
  let idCounter = 10;

  const basePorts: CatalogAppPorts = {
    generateId: () => `0194f0b0-0000-7000-8000-0000000000${++idCounter}`,
    runInTransaction: async (work) => work({}),
    requireWarehouseMember: async () =>
      ok({ warehouseId: WAREHOUSE_ID, activeRole: "wms_operator", isSandbox: false }),
    lockWarehouseForUpdate: async () => ({ id: WAREHOUSE_ID, isSandbox: false }),
    hasBinCanonicalAddressInTx: async () => false,
    usageProvider: noopCatalogUsageProvider,
    storage,
    uploadRateLimit: {
      consumeUploadAttempt: async () => ({
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: 14,
      }),
    },
    categories: {
      listByWarehouse: async () => [],
      findByIdInTx: async () => null,
      findByIdInTxForUpdate: async () => null,
      existsByNameCaseInsensitiveInTx: async () => false,
      countSkusInCategoryInTx: async () => 0,
      insertCategory: async (_tx, input) => ({
        id: input.id,
        warehouseId: input.warehouseId,
        name: input.name,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      updateCategoryName: async () => null,
      updateCategoryActiveState: async () => null,
      deleteCategory: async () => false,
    },
    skus: {
      listDirectory: async () => ({ items: [], hasNext: false, hasPrev: false, nextCursor: null }),
      findByIdReadOnly: async () => null,
      findByIdInTx: async () => null,
      findByIdInTxForUpdate: async () => null,
      countActiveSkusReadOnly: async () => 0,
      countActiveSkusInTx: async () => 0,
      existsBySkuCodeInTx: async () => false,
      existsCatalogBarcodeInTx: async () => false,
      getChildCountsInTx: async () => ({ packagingCount: 0, batchCount: 0 }),
      insertSku: async (_tx, input) => ({
        id: input.id,
        warehouseId: input.warehouseId,
        categoryId: input.categoryId,
        skuCode: input.skuCode,
        name: input.name,
        description: input.description,
        baseUom: input.baseUom,
        barcode: input.barcode,
        weightKg: input.weightKg ? Number(input.weightKg) : null,
        lengthCm: input.lengthCm ? Number(input.lengthCm) : null,
        widthCm: input.widthCm ? Number(input.widthCm) : null,
        heightCm: input.heightCm ? Number(input.heightCm) : null,
        trackBatches: input.trackBatches,
        requiresExpiry: input.requiresExpiry,
        thumbnailKey: input.thumbnailKey,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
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
  };

  return { ports: { ...basePorts, ...overrides }, storage };
}

describe("T8: CatalogUsagePort, SKU Category, SKU lifecycle, quota, and thumbnail use cases", () => {
  it("enforces category uniqueness, delete protection, and operator role checks", async () => {
    const { ports } = buildMockPorts({
      requireWarehouseMember: async () =>
        ok({ warehouseId: WAREHOUSE_ID, activeRole: "picker", isSandbox: false }),
    });
    const categoriesUseCases = createCategoryUseCases(ports);
    const forbidden = await categoriesUseCases.createSkuCategory(USER_ID, WAREHOUSE_ID, {
      name: "Dry Goods",
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.error.code).toBe("FORBIDDEN");
    }

    const { ports: opPorts } = buildMockPorts({
      categories: {
        ...buildMockPorts().ports.categories,
        findByIdInTxForUpdate: async () => ({
          id: "cat-1",
          warehouseId: WAREHOUSE_ID,
          name: "Dry Goods",
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
        countSkusInCategoryInTx: async () => 2,
      },
    });
    const blockedDelete = await createCategoryUseCases(opPorts).deleteSkuCategory(
      USER_ID,
      WAREHOUSE_ID,
      "cat-1",
    );
    expect(blockedDelete.ok).toBe(false);
    if (!blockedDelete.ok) {
      expect(blockedDelete.error.details?.reason).toBe(
        CATALOG_ERROR_REASONS.CATEGORY_REFERENCED_BY_SKUS,
      );
    }
  });

  it("serializes active-SKU quota (200 Custom) and rolls back uploaded thumbnail on failure (AC-05, AC-06)", async () => {
    const { ports, storage } = buildMockPorts({
      skus: {
        ...buildMockPorts().ports.skus,
        countActiveSkusInTx: async () => 200,
      },
    });
    const skuUseCases = createSkuUseCases(ports);
    const quotaFail = await skuUseCases.createSku(USER_ID, WAREHOUSE_ID, {
      skuCode: "sku-201",
      name: "Widget 201",
      baseUom: "piece",
      trackBatches: false,
      requiresExpiry: false,
      thumbnailUpload: { bytes: VALID_JPEG, mimeType: "image/jpeg" },
    });

    expect(quotaFail.ok).toBe(false);
    if (!quotaFail.ok) {
      expect(quotaFail.error.code).toBe("QUOTA_EXCEEDED");
    }
    expect(storage.storedObjects.size).toBe(0);
  });

  it("blocks thumbnail upload before touching storage when rate-limited (AC-06b)", async () => {
    const { ports, storage } = buildMockPorts({
      uploadRateLimit: {
        consumeUploadAttempt: async () => ({
          allowed: false,
          retryAfterSeconds: 24,
          remainingAttempts: 0,
        }),
      },
    });
    const result = await createSkuUseCases(ports).createSku(USER_ID, WAREHOUSE_ID, {
      skuCode: "sku-001",
      name: "Widget",
      baseUom: "piece",
      trackBatches: false,
      requiresExpiry: false,
      thumbnailUpload: { bytes: VALID_JPEG, mimeType: "image/jpeg" },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("RATE_LIMITED");
      expect(result.error.details?.retryAfterSeconds).toBe(24);
    }
    expect(storage.storedObjects.size).toBe(0);
  });

  it("allows keeping an already-assigned inactive category on SKU edit while blocking new assignments (AC-02)", async () => {
    const { ports } = buildMockPorts({
      categories: {
        ...buildMockPorts().ports.categories,
        findByIdInTx: async (_tx, _wh, catId) => ({
          id: catId,
          warehouseId: WAREHOUSE_ID,
          name: "Old Cat",
          isActive: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
      skus: {
        ...buildMockPorts().ports.skus,
        findByIdInTxForUpdate: async () => ({
          id: "sku-1",
          warehouseId: WAREHOUSE_ID,
          categoryId: "cat-inactive",
          skuCode: "SKU-001",
          name: "Old Name",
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
        updateSku: async (_tx, _wh, _id, input) => ({
          id: "sku-1",
          warehouseId: WAREHOUSE_ID,
          categoryId: input.categoryId,
          skuCode: "SKU-001",
          name: input.name,
          description: input.description,
          baseUom: input.baseUom,
          barcode: input.barcode,
          weightKg: null,
          lengthCm: null,
          widthCm: null,
          heightCm: null,
          trackBatches: input.trackBatches,
          requiresExpiry: input.requiresExpiry,
          thumbnailKey: input.thumbnailKey,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    });

    const editOk = await createSkuUseCases(ports).updateSku(USER_ID, WAREHOUSE_ID, "sku-1", {
      categoryId: "cat-inactive",
      name: "Updated Name",
      baseUom: "piece",
      trackBatches: false,
      requiresExpiry: false,
    });
    expect(editOk.ok).toBe(true);

    const reassignBlocked = await createSkuUseCases(ports).updateSku(
      USER_ID,
      WAREHOUSE_ID,
      "sku-1",
      {
        categoryId: "cat-other-inactive",
        name: "Updated Name",
        baseUom: "piece",
        trackBatches: false,
        requiresExpiry: false,
      },
    );
    expect(reassignBlocked.ok).toBe(false);
    if (!reassignBlocked.ok) {
      expect(reassignBlocked.error.details?.reason).toBe(CATALOG_ERROR_REASONS.CATEGORY_INACTIVE);
    }
  });

  it("blocks SKU deactivation and deletion when CatalogUsagePort reports stock or documents (AC-05, AC-11b)", async () => {
    const baseSku = {
      id: "sku-1",
      warehouseId: WAREHOUSE_ID,
      categoryId: null,
      skuCode: "SKU-001",
      name: "Widget",
      description: null,
      baseUom: "piece" as const,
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
    };

    const { ports } = buildMockPorts({
      usageProvider: {
        ...noopCatalogUsageProvider,
        inspectSkuUsage: async () => ({
          hasActiveStock: true,
          hasOpenDocuments: false,
          hasStockOrLedgerReferences: true,
          hasDocumentReferences: false,
        }),
      },
      skus: {
        ...buildMockPorts().ports.skus,
        findByIdInTxForUpdate: async () => baseSku,
      },
    });

    const deactivateFail = await createSkuUseCases(ports).deactivateSku(
      USER_ID,
      WAREHOUSE_ID,
      "sku-1",
    );
    expect(deactivateFail.ok).toBe(false);
    if (!deactivateFail.ok) {
      expect(deactivateFail.error.details?.reason).toBe(
        CATALOG_ERROR_REASONS.SKU_HAS_STOCK_OR_DOCUMENTS,
      );
    }

    const deleteFail = await createSkuUseCases(ports).deleteSku(USER_ID, WAREHOUSE_ID, "sku-1");
    expect(deleteFail.ok).toBe(false);
    if (!deleteFail.ok) {
      expect(deleteFail.error.details?.reason).toBe(CATALOG_ERROR_REASONS.SKU_REFERENCED);
    }
  });

  it("returns NOT_FOUND when non-member probes tenant", async () => {
    const { ports } = buildMockPorts({
      requireWarehouseMember: async () => err(createAppError("NOT_FOUND", "Warehouse not found.")),
    });
    const result = await createSkuUseCases(ports).createSku(USER_ID, WAREHOUSE_ID, {
      skuCode: "SKU-001",
      name: "Widget",
      baseUom: "piece",
      trackBatches: false,
      requiresExpiry: false,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("NOT_FOUND");
    }
  });

  it("cleans up uploaded thumbnail if runInTransaction throws unexpectedly on createSku or updateSku (AC-06)", async () => {
    const { ports, storage } = buildMockPorts({
      runInTransaction: async () => {
        throw new Error("Connection reset by peer");
      },
    });
    const skuUseCases = createSkuUseCases(ports);

    await expect(
      skuUseCases.createSku(USER_ID, WAREHOUSE_ID, {
        skuCode: "SKU-ERR",
        name: "Thrown Tx SKU",
        baseUom: "piece",
        trackBatches: false,
        requiresExpiry: false,
        thumbnailUpload: { bytes: VALID_JPEG, mimeType: "image/jpeg" },
      }),
    ).rejects.toThrow("Connection reset by peer");
    expect(storage.storedObjects.size).toBe(0);

    await expect(
      skuUseCases.updateSku(USER_ID, WAREHOUSE_ID, "sku-1", {
        name: "Thrown Tx SKU",
        baseUom: "piece",
        trackBatches: false,
        requiresExpiry: false,
        thumbnailUpload: { bytes: VALID_JPEG, mimeType: "image/jpeg" },
      }),
    ).rejects.toThrow("Connection reset by peer");
    expect(storage.storedObjects.size).toBe(0);
  });

  it("blocks SKU metric increase exceeding occupied bin limits and Category deactivate/delete when Putaway Rule references exist (AC-12b)", async () => {
    const baseSku = {
      id: "sku-1",
      warehouseId: WAREHOUSE_ID,
      categoryId: "cat-1",
      skuCode: "SKU-001",
      name: "Widget",
      description: null,
      baseUom: "piece" as const,
      barcode: null,
      weightKg: 2,
      lengthCm: 10,
      widthCm: 10,
      heightCm: 10,
      trackBatches: false,
      requiresExpiry: false,
      thumbnailKey: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const { ports } = buildMockPorts({
      usageProvider: {
        ...noopCatalogUsageProvider,
        inspectCategoryUsageInTx: async () => ({ hasPutawayRuleReferences: true }),
        validateSkuMetricsUpdateInTx: async () => ({
          valid: false,
          conflictingBinAddress: "STOR-01-01-1-A",
          reason: "Exceeds occupied bin limit",
        }),
      },
      skus: {
        ...buildMockPorts().ports.skus,
        findByIdInTxForUpdate: async () => baseSku,
      },
      categories: {
        ...buildMockPorts().ports.categories,
        findByIdInTxForUpdate: async () => ({
          id: "cat-1",
          warehouseId: WAREHOUSE_ID,
          name: "Cat 1",
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
        updateCategoryActiveState: async (_tx, _wh, id, isActive) => ({
          id,
          warehouseId: WAREHOUSE_ID,
          name: "Cat 1",
          isActive,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    });

    const skuUpdateFail = await createSkuUseCases(ports).updateSku(USER_ID, WAREHOUSE_ID, "sku-1", {
      categoryId: "cat-1",
      name: "Widget",
      baseUom: "piece",
      weightKg: 50,
      trackBatches: false,
      requiresExpiry: false,
    });
    expect(skuUpdateFail.ok).toBe(false);
    if (!skuUpdateFail.ok) {
      expect(skuUpdateFail.error.code).toBe("CONFLICT");
    }

    const catDeactivateFail = await createCategoryUseCases(ports).deactivateSkuCategory(
      USER_ID,
      WAREHOUSE_ID,
      "cat-1",
    );
    expect(catDeactivateFail.ok).toBe(false);
    if (!catDeactivateFail.ok) {
      expect(catDeactivateFail.error.code).toBe("CONFLICT");
    }

    const catReactivateOk = await createCategoryUseCases(ports).reactivateSkuCategory(
      USER_ID,
      WAREHOUSE_ID,
      "cat-1",
    );
    expect(catReactivateOk.ok).toBe(true);
  });

  it("acquires lockWarehouseForUpdate in updateSku and deactivateSku", async () => {
    let lockCalls = 0;
    const { ports } = buildMockPorts({
      lockWarehouseForUpdate: async () => {
        lockCalls += 1;
        return { id: WAREHOUSE_ID, isSandbox: false };
      },
      skus: {
        listDirectory: async () => ({
          items: [],
          hasNext: false,
          hasPrev: false,
          nextCursor: null,
        }),
        findByIdReadOnly: async () => null,
        findByIdInTx: async () => null,
        findByIdInTxForUpdate: async () => ({
          id: "sku-1",
          warehouseId: WAREHOUSE_ID,
          categoryId: null,
          skuCode: "SKU-1",
          name: "Widget",
          description: null,
          baseUom: "piece",
          barcode: null,
          weightKg: 1,
          lengthCm: 10,
          widthCm: 10,
          heightCm: 10,
          trackBatches: false,
          requiresExpiry: false,
          thumbnailKey: null,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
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
    });

    await createSkuUseCases(ports).updateSku(USER_ID, WAREHOUSE_ID, "sku-1", {
      categoryId: null,
      name: "Widget 2",
      baseUom: "piece",
      weightKg: 1,
      trackBatches: false,
      requiresExpiry: false,
    });
    expect(lockCalls).toBe(1);

    await createSkuUseCases(ports).deactivateSku(USER_ID, WAREHOUSE_ID, "sku-1");
    expect(lockCalls).toBe(2);
  });
});
