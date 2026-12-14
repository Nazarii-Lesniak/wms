import { describe, expect, it } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";
import { createInMemoryStoragePort } from "@/shared/storage";
import { CATALOG_ERROR_REASONS } from "../domain";
import { createPartnerUseCases } from "./partners-use-cases";
import { type CatalogAppPorts, noopCatalogUsageProvider } from "./ports";
import { createCatalogQueries } from "./queries";

const WAREHOUSE_ID = "0194f0b0-0000-7000-8000-000000000001";
const USER_ID = "0194f0b0-0000-7000-8000-000000000002";

function buildPorts(overrides?: Partial<CatalogAppPorts>): CatalogAppPorts {
  return {
    generateId: () => "0194f0b0-0000-7000-8000-000000000055",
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
      findByIdReadOnly: async () => ({
        sku: {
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
          requiresExpiry: false,
          thumbnailKey: null,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        categoryName: null,
      }),
      findByIdInTx: async () => null,
      findByIdInTxForUpdate: async () => null,
      countActiveSkusReadOnly: async () => 14,
      countActiveSkusInTx: async () => 14,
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
      findByIdInTxForUpdate: async () => ({
        id: "partner-1",
        warehouseId: WAREHOUSE_ID,
        partnerCode: "SUP-01",
        name: "Acme Corp",
        roleType: "both",
        contactName: null,
        workEmail: null,
        businessPhone: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      existsByPartnerCodeInTx: async () => false,
      insertPartner: async (_tx, input) => ({
        id: input.id,
        warehouseId: input.warehouseId,
        partnerCode: input.partnerCode,
        name: input.name,
        roleType: input.roleType,
        contactName: input.contactName,
        workEmail: input.workEmail,
        businessPhone: input.businessPhone,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      updatePartner: async (_tx, _wh, _id, input) => ({
        id: "partner-1",
        warehouseId: WAREHOUSE_ID,
        partnerCode: "SUP-01",
        name: input.name,
        roleType: input.roleType,
        contactName: input.contactName,
        workEmail: input.workEmail,
        businessPhone: input.businessPhone,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      updatePartnerActiveState: async (_tx, _wh, _id, isActive) => ({
        id: "partner-1",
        warehouseId: WAREHOUSE_ID,
        partnerCode: "SUP-01",
        name: "Acme Corp",
        roleType: "both",
        contactName: null,
        workEmail: null,
        businessPhone: null,
        isActive,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      deletePartner: async () => true,
    },
    ...overrides,
  };
}

describe("T11: Partners and read-only catalog query use cases", () => {
  it("allows soft deactivation of referenced partners while blocking hard delete and incompatible role narrowing (AC-11, AC-11b)", async () => {
    const referencedPorts = buildPorts({
      usageProvider: {
        ...noopCatalogUsageProvider,
        inspectPartnerUsage: async () => ({
          hasInboundAsnReferences: true,
          hasOutboundOrderReferences: false,
        }),
      },
    });
    const partnerUseCases = createPartnerUseCases(referencedPorts);

    const deactivateOk = await partnerUseCases.deactivatePartner(
      USER_ID,
      WAREHOUSE_ID,
      "partner-1",
    );
    expect(deactivateOk.ok).toBe(true);
    if (deactivateOk.ok) {
      expect(deactivateOk.value.isActive).toBe(false);
    }

    const deleteBlocked = await partnerUseCases.deletePartner(USER_ID, WAREHOUSE_ID, "partner-1");
    expect(deleteBlocked.ok).toBe(false);
    if (!deleteBlocked.ok) {
      expect(deleteBlocked.error.details?.reason).toBe(CATALOG_ERROR_REASONS.PARTNER_REFERENCED);
    }

    const narrowBlocked = await partnerUseCases.updatePartner(USER_ID, WAREHOUSE_ID, "partner-1", {
      name: "Acme Corp",
      roleType: "customer",
    });
    expect(narrowBlocked.ok).toBe(false);
    if (!narrowBlocked.ok) {
      expect(narrowBlocked.error.details?.reason).toBe(
        CATALOG_ERROR_REASONS.PARTNER_ROLE_NARROWING_BLOCKED,
      );
    }
  });

  it("allows 9-role read-only browse and hides existence for non-members (AC-12, AC-13)", async () => {
    const pickerPorts = buildPorts({
      requireWarehouseMember: async () =>
        ok({ warehouseId: WAREHOUSE_ID, activeRole: "picker", isSandbox: false }),
    });
    const queries = createCatalogQueries(pickerPorts);

    const skuList = await queries.listSkus(USER_ID, WAREHOUSE_ID, { limit: 25 });
    expect(skuList.ok).toBe(true);
    if (skuList.ok) {
      expect(skuList.value.capabilities.canRead).toBe(true);
      expect(skuList.value.capabilities.canWriteCatalog).toBe(false);
      expect(skuList.value.capabilities.canManageBatchHold).toBe(false);
      expect(skuList.value.quotaSummary.activeSkuCap).toBe(200);
    }

    const detail = await queries.getSkuDetail(USER_ID, WAREHOUSE_ID, "sku-1");
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.value.usageFlags).toEqual({
        baseUomLocked: false,
        trackingFlagsLocked: false,
        barcodeLocked: false,
      });
    }

    const usedDetailPorts = buildPorts({
      usageProvider: {
        ...noopCatalogUsageProvider,
        inspectSkuUsage: async () => ({
          hasActiveStock: true,
          hasOpenDocuments: false,
          hasStockOrLedgerReferences: true,
          hasDocumentReferences: false,
        }),
        inspectPackagingUsage: async () => ({
          hasStockOrLedgerReferences: true,
          hasDocumentReferences: false,
        }),
      },
      packaging: {
        ...buildPorts().packaging,
        listBySku: async () => [
          {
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
          },
        ],
      },
    });
    const usedDetail = await createCatalogQueries(usedDetailPorts).getSkuDetail(
      USER_ID,
      WAREHOUSE_ID,
      "sku-1",
    );
    expect(usedDetail.ok).toBe(true);
    if (usedDetail.ok) {
      expect(usedDetail.value.usageFlags).toEqual({
        baseUomLocked: true,
        trackingFlagsLocked: true,
        barcodeLocked: true,
      });
      expect(usedDetail.value.packagingLocks["pkg-1"]).toEqual({
        multiplierLocked: true,
        barcodeLocked: true,
      });
    }

    const nonMemberPorts = buildPorts({
      requireWarehouseMember: async () => err(createAppError("NOT_FOUND", "Warehouse not found.")),
    });
    const denied = await createCatalogQueries(nonMemberPorts).listPartners(USER_ID, WAREHOUSE_ID, {
      limit: 25,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.error.code).toBe("NOT_FOUND");
    }
  });
});
