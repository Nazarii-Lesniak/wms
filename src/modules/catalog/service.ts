import { hasBinCanonicalAddressInTx } from "@/modules/topology";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import { type AppError, err, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProviderOrDefault,
  setCrossModuleProvider,
} from "@/shared/runtime";
import { createUploadThingStoragePort } from "@/shared/storage";
import {
  type BatchHoldTransitionResult,
  createBatchHoldUseCases,
} from "./application/batch-holds-use-cases";
import {
  type CreateBatchInput,
  createBatchUseCases,
  type UpdateBatchDatesInput,
} from "./application/batches-use-cases";
import { createCategoryUseCases } from "./application/categories-use-cases";
import {
  createPackagingUseCases,
  type SaveSkuPackagingInput,
} from "./application/packaging-use-cases";
import {
  type CreatePartnerInput,
  createPartnerUseCases,
  type UpdatePartnerInput,
} from "./application/partners-use-cases";
import {
  type BatchDto,
  type BatchHoldEventDto,
  type CatalogAppPorts,
  type CatalogUsagePort,
  noopCatalogUsageProvider,
  type PartnerDto,
  type SkuCategoryDto,
  type SkuCategorySummaryDto,
  type SkuDto,
  type SkuPackagingDto,
} from "./application/ports";
import {
  type ActiveSkuQuotaSummary,
  type BatchWithHoldHistoryDto,
  createCatalogQueries,
  type PackagingUsageLockFlags,
  type PartnerDirectoryPageDto,
  type SkuDetailDto,
  type SkuDirectoryListItemDto,
  type SkuDirectoryPageDto,
  type SkuUsageLockFlags,
} from "./application/queries";
import {
  type CreateSkuInput,
  createSkuUseCases,
  type ThumbnailUploadPayload,
  type UpdateSkuInput,
} from "./application/skus-use-cases";
import { createCatalogNotFoundError, type PartnerRoleType } from "./domain";
import {
  BatchHoldEventRepository,
  BatchRepository,
  CategoryRepository,
  PackagingRepository,
  PartnerRepository,
  SkuRepository,
  UploadRateLimitRepository,
} from "./infrastructure";

/**
 * Registers the live cross-module usage provider (`inventory`, `inbound`, `outbound` in Steps 5-7).
 */
export function setCatalogUsageProvider(provider: CatalogUsagePort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.CATALOG_USAGE, provider);
}

function buildDefaultCatalogPorts(): CatalogAppPorts {
  const categoryRepository = new CategoryRepository();
  const skuRepository = new SkuRepository();
  const packagingRepository = new PackagingRepository();
  const batchRepository = new BatchRepository();
  const batchHoldEventRepository = new BatchHoldEventRepository();
  const partnerRepository = new PartnerRepository();
  const uploadRateLimitRepository = new UploadRateLimitRepository();
  const storage = createUploadThingStoragePort();

  return {
    generateId: generateUuidV7,
    runInTransaction: (work) =>
      withResultTransaction((transaction) => work(transaction as unknown)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const contextResult = await requireWarehouseContext(userId, warehouseId);
      if (!contextResult.ok) {
        return contextResult;
      }
      return {
        ok: true,
        value: {
          warehouseId: contextResult.value.warehouse.id,
          activeRole: contextResult.value.activeRole,
          isSandbox: contextResult.value.warehouse.isSandbox,
        },
      };
    },
    lockWarehouseForUpdate: (transaction, warehouseId) =>
      lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId),
    hasBinCanonicalAddressInTx: (transaction, warehouseId, normalizedBarcode) =>
      hasBinCanonicalAddressInTx(
        transaction as DatabaseTransaction,
        warehouseId,
        normalizedBarcode,
      ),
    usageProvider: getCrossModuleProviderOrDefault<CatalogUsagePort>(
      CROSS_MODULE_PROVIDER_KEYS.CATALOG_USAGE,
      noopCatalogUsageProvider,
    ),
    storage,
    uploadRateLimit: {
      consumeUploadAttempt: (accountHolderId, now) =>
        uploadRateLimitRepository.consumeUploadAttempt(accountHolderId, now),
    },
    categories: {
      listByWarehouse: (warehouseId) => categoryRepository.listByWarehouse(warehouseId),
      findByIdInTx: (transaction, warehouseId, categoryId) =>
        categoryRepository.findByIdInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          categoryId,
        ),
      findByIdInTxForUpdate: (transaction, warehouseId, categoryId) =>
        categoryRepository.findByIdInTxForUpdate(
          transaction as DatabaseTransaction,
          warehouseId,
          categoryId,
        ),
      existsByNameCaseInsensitiveInTx: (transaction, warehouseId, name, excludeCategoryId) =>
        categoryRepository.existsByNameCaseInsensitiveInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          name,
          excludeCategoryId,
        ),
      countSkusInCategoryInTx: (transaction, warehouseId, categoryId) =>
        categoryRepository.countSkusInCategoryInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          categoryId,
        ),
      insertCategory: (transaction, input) =>
        categoryRepository.insertCategory(transaction as DatabaseTransaction, input),
      updateCategoryName: (transaction, warehouseId, categoryId, name) =>
        categoryRepository.updateCategoryName(
          transaction as DatabaseTransaction,
          warehouseId,
          categoryId,
          name,
        ),
      updateCategoryActiveState: (transaction, warehouseId, categoryId, isActive) =>
        categoryRepository.updateCategoryActiveState(
          transaction as DatabaseTransaction,
          warehouseId,
          categoryId,
          isActive,
        ),
      deleteCategory: (transaction, warehouseId, categoryId) =>
        categoryRepository.deleteCategory(
          transaction as DatabaseTransaction,
          warehouseId,
          categoryId,
        ),
    },
    skus: {
      listDirectory: (warehouseId, filters) => skuRepository.listDirectory(warehouseId, filters),
      findByIdReadOnly: (warehouseId, skuId) => skuRepository.findByIdReadOnly(warehouseId, skuId),
      findByIdInTx: (transaction, warehouseId, skuId) =>
        skuRepository.findByIdInTx(transaction as DatabaseTransaction, warehouseId, skuId),
      findByIdInTxForUpdate: (transaction, warehouseId, skuId) =>
        skuRepository.findByIdInTxForUpdate(transaction as DatabaseTransaction, warehouseId, skuId),
      countActiveSkusReadOnly: (warehouseId) => skuRepository.countActiveSkusReadOnly(warehouseId),
      countActiveSkusInTx: (transaction, warehouseId) =>
        skuRepository.countActiveSkusInTx(transaction as DatabaseTransaction, warehouseId),
      existsBySkuCodeInTx: (transaction, warehouseId, skuCode, excludeSkuId) =>
        skuRepository.existsBySkuCodeInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          skuCode,
          excludeSkuId,
        ),
      existsCatalogBarcodeInTx: (transaction, warehouseId, normalizedBarcode, excludeTarget) =>
        skuRepository.existsCatalogBarcodeInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          normalizedBarcode,
          excludeTarget,
        ),
      getChildCountsInTx: (transaction, warehouseId, skuId) =>
        skuRepository.getChildCountsInTx(transaction as DatabaseTransaction, warehouseId, skuId),
      insertSku: (transaction, input) =>
        skuRepository.insertSku(transaction as DatabaseTransaction, input),
      updateSku: (transaction, warehouseId, skuId, input) =>
        skuRepository.updateSku(transaction as DatabaseTransaction, warehouseId, skuId, input),
      updateSkuActiveState: (transaction, warehouseId, skuId, isActive) =>
        skuRepository.updateSkuActiveState(
          transaction as DatabaseTransaction,
          warehouseId,
          skuId,
          isActive,
        ),
      deleteSku: (transaction, warehouseId, skuId) =>
        skuRepository.deleteSku(transaction as DatabaseTransaction, warehouseId, skuId),
    },
    packaging: {
      listBySku: (warehouseId, skuId) => packagingRepository.listBySku(warehouseId, skuId),
      findByIdInTxForUpdate: (transaction, warehouseId, packagingId) =>
        packagingRepository.findByIdInTxForUpdate(
          transaction as DatabaseTransaction,
          warehouseId,
          packagingId,
        ),
      existsTierNameCaseInsensitiveInTx: (
        transaction,
        warehouseId,
        skuId,
        tierName,
        excludePackagingId,
      ) =>
        packagingRepository.existsTierNameCaseInsensitiveInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          skuId,
          tierName,
          excludePackagingId,
        ),
      insertPackaging: (transaction, input) =>
        packagingRepository.insertPackaging(transaction as DatabaseTransaction, input),
      updatePackaging: (transaction, warehouseId, packagingId, input) =>
        packagingRepository.updatePackaging(
          transaction as DatabaseTransaction,
          warehouseId,
          packagingId,
          input,
        ),
      updatePackagingActiveState: (transaction, warehouseId, packagingId, isActive) =>
        packagingRepository.updatePackagingActiveState(
          transaction as DatabaseTransaction,
          warehouseId,
          packagingId,
          isActive,
        ),
      deletePackaging: (transaction, warehouseId, packagingId) =>
        packagingRepository.deletePackaging(
          transaction as DatabaseTransaction,
          warehouseId,
          packagingId,
        ),
    },
    batches: {
      listBySku: (warehouseId, skuId) => batchRepository.listBySku(warehouseId, skuId),
      findByIdInTxForUpdate: (transaction, warehouseId, batchId) =>
        batchRepository.findByIdInTxForUpdate(
          transaction as DatabaseTransaction,
          warehouseId,
          batchId,
        ),
      existsByBatchNumberInTx: (transaction, warehouseId, skuId, batchNumber) =>
        batchRepository.existsByBatchNumberInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          skuId,
          batchNumber,
        ),
      insertBatch: (transaction, input) =>
        batchRepository.insertBatch(transaction as DatabaseTransaction, input),
      updateBatchDates: (transaction, warehouseId, batchId, input) =>
        batchRepository.updateBatchDates(
          transaction as DatabaseTransaction,
          warehouseId,
          batchId,
          input,
        ),
      updateHoldState: (transaction, warehouseId, batchId, input) =>
        batchRepository.updateHoldState(
          transaction as DatabaseTransaction,
          warehouseId,
          batchId,
          input,
        ),
      deleteBatch: (transaction, warehouseId, batchId) =>
        batchRepository.deleteBatch(transaction as DatabaseTransaction, warehouseId, batchId),
    },
    batchHoldEvents: {
      listByBatch: (warehouseId, batchId) =>
        batchHoldEventRepository.listByBatch(warehouseId, batchId),
      hasHoldHistory: (transaction, warehouseId, batchId) =>
        batchHoldEventRepository.hasHoldHistory(
          transaction as DatabaseTransaction,
          warehouseId,
          batchId,
        ),
      insertEvent: (transaction, input) =>
        batchHoldEventRepository.insertEvent(transaction as DatabaseTransaction, input),
    },
    partners: {
      listDirectory: (warehouseId, filters) =>
        partnerRepository.listDirectory(warehouseId, filters),
      findByIdInTxForUpdate: (transaction, warehouseId, partnerId) =>
        partnerRepository.findByIdInTxForUpdate(
          transaction as DatabaseTransaction,
          warehouseId,
          partnerId,
        ),
      existsByPartnerCodeInTx: (transaction, warehouseId, partnerCode, excludePartnerId) =>
        partnerRepository.existsByPartnerCodeInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          partnerCode,
          excludePartnerId,
        ),
      insertPartner: (transaction, input) =>
        partnerRepository.insertPartner(transaction as DatabaseTransaction, input),
      updatePartner: (transaction, warehouseId, partnerId, input) =>
        partnerRepository.updatePartner(
          transaction as DatabaseTransaction,
          warehouseId,
          partnerId,
          input,
        ),
      updatePartnerActiveState: (transaction, warehouseId, partnerId, isActive) =>
        partnerRepository.updatePartnerActiveState(
          transaction as DatabaseTransaction,
          warehouseId,
          partnerId,
          isActive,
        ),
      deletePartner: (transaction, warehouseId, partnerId) =>
        partnerRepository.deletePartner(transaction as DatabaseTransaction, warehouseId, partnerId),
    },
  };
}

async function withCatalogAuditLog<TValue>(
  operation: string,
  warehouseId: string,
  actorUserId: string,
  work: () => Promise<Result<TValue, AppError>>,
): Promise<Result<TValue, AppError>> {
  const startedAt = Date.now();
  try {
    const result = await work();
    console.info(
      JSON.stringify({
        module: "catalog",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: result.ok ? "ok" : result.error.code,
      }),
    );
    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        module: "catalog",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: "error",
        errorMessage: error instanceof Error ? error.message : String(error),
      }),
    );
    throw error;
  }
}

function validateIds(...ids: readonly string[]): boolean {
  return ids.every((id) => isValidUuid(id));
}

export async function listSkuCategories(userId: string, warehouseId: string) {
  if (!validateIds(userId, warehouseId)) {
    return err(createCatalogNotFoundError("SKU Category"));
  }
  return createCatalogQueries(buildDefaultCatalogPorts()).listSkuCategories(userId, warehouseId);
}

export async function createSkuCategory(
  userId: string,
  warehouseId: string,
  input: { readonly name: string },
) {
  if (!validateIds(userId, warehouseId)) {
    return err(createCatalogNotFoundError("SKU Category"));
  }
  return withCatalogAuditLog("createSkuCategory", warehouseId, userId, () =>
    createCategoryUseCases(buildDefaultCatalogPorts()).createSkuCategory(
      userId,
      warehouseId,
      input,
    ),
  );
}

export async function updateSkuCategory(
  userId: string,
  warehouseId: string,
  categoryId: string,
  input: { readonly name: string },
) {
  if (!validateIds(userId, warehouseId, categoryId)) {
    return err(createCatalogNotFoundError("SKU Category"));
  }
  return withCatalogAuditLog("updateSkuCategory", warehouseId, userId, () =>
    createCategoryUseCases(buildDefaultCatalogPorts()).updateSkuCategory(
      userId,
      warehouseId,
      categoryId,
      input,
    ),
  );
}

export async function deactivateSkuCategory(
  userId: string,
  warehouseId: string,
  categoryId: string,
) {
  if (!validateIds(userId, warehouseId, categoryId)) {
    return err(createCatalogNotFoundError("SKU Category"));
  }
  return withCatalogAuditLog("deactivateSkuCategory", warehouseId, userId, () =>
    createCategoryUseCases(buildDefaultCatalogPorts()).deactivateSkuCategory(
      userId,
      warehouseId,
      categoryId,
    ),
  );
}

export async function reactivateSkuCategory(
  userId: string,
  warehouseId: string,
  categoryId: string,
) {
  if (!validateIds(userId, warehouseId, categoryId)) {
    return err(createCatalogNotFoundError("SKU Category"));
  }
  return withCatalogAuditLog("reactivateSkuCategory", warehouseId, userId, () =>
    createCategoryUseCases(buildDefaultCatalogPorts()).reactivateSkuCategory(
      userId,
      warehouseId,
      categoryId,
    ),
  );
}

export async function deleteSkuCategory(userId: string, warehouseId: string, categoryId: string) {
  if (!validateIds(userId, warehouseId, categoryId)) {
    return err(createCatalogNotFoundError("SKU Category"));
  }
  return withCatalogAuditLog("deleteSkuCategory", warehouseId, userId, () =>
    createCategoryUseCases(buildDefaultCatalogPorts()).deleteSkuCategory(
      userId,
      warehouseId,
      categoryId,
    ),
  );
}

export async function listSkus(
  userId: string,
  warehouseId: string,
  filters: {
    readonly categoryId?: string;
    readonly isActive?: boolean;
    readonly trackBatches?: boolean;
    readonly isHeld?: boolean;
    readonly search?: string;
    readonly after?: string;
    readonly limit: number;
  },
) {
  if (!validateIds(userId, warehouseId)) {
    return err(createCatalogNotFoundError("SKU"));
  }
  return createCatalogQueries(buildDefaultCatalogPorts()).listSkus(userId, warehouseId, filters);
}

export async function getSkuDetail(userId: string, warehouseId: string, skuId: string) {
  if (!validateIds(userId, warehouseId, skuId)) {
    return err(createCatalogNotFoundError("SKU"));
  }
  return createCatalogQueries(buildDefaultCatalogPorts()).getSkuDetail(userId, warehouseId, skuId);
}

export async function createSku(userId: string, warehouseId: string, input: CreateSkuInput) {
  if (!validateIds(userId, warehouseId)) {
    return err(createCatalogNotFoundError("SKU"));
  }
  return withCatalogAuditLog("createSku", warehouseId, userId, () =>
    createSkuUseCases(buildDefaultCatalogPorts()).createSku(userId, warehouseId, input),
  );
}

export async function updateSku(
  userId: string,
  warehouseId: string,
  skuId: string,
  input: UpdateSkuInput,
) {
  if (!validateIds(userId, warehouseId, skuId)) {
    return err(createCatalogNotFoundError("SKU"));
  }
  return withCatalogAuditLog("updateSku", warehouseId, userId, () =>
    createSkuUseCases(buildDefaultCatalogPorts()).updateSku(userId, warehouseId, skuId, input),
  );
}

export async function deactivateSku(userId: string, warehouseId: string, skuId: string) {
  if (!validateIds(userId, warehouseId, skuId)) {
    return err(createCatalogNotFoundError("SKU"));
  }
  return withCatalogAuditLog("deactivateSku", warehouseId, userId, () =>
    createSkuUseCases(buildDefaultCatalogPorts()).deactivateSku(userId, warehouseId, skuId),
  );
}

export async function reactivateSku(userId: string, warehouseId: string, skuId: string) {
  if (!validateIds(userId, warehouseId, skuId)) {
    return err(createCatalogNotFoundError("SKU"));
  }
  return withCatalogAuditLog("reactivateSku", warehouseId, userId, () =>
    createSkuUseCases(buildDefaultCatalogPorts()).reactivateSku(userId, warehouseId, skuId),
  );
}

export async function deleteSku(userId: string, warehouseId: string, skuId: string) {
  if (!validateIds(userId, warehouseId, skuId)) {
    return err(createCatalogNotFoundError("SKU"));
  }
  return withCatalogAuditLog("deleteSku", warehouseId, userId, () =>
    createSkuUseCases(buildDefaultCatalogPorts()).deleteSku(userId, warehouseId, skuId),
  );
}

export async function createSkuPackaging(
  userId: string,
  warehouseId: string,
  skuId: string,
  input: SaveSkuPackagingInput,
) {
  if (!validateIds(userId, warehouseId, skuId)) {
    return err(createCatalogNotFoundError("SKU Packaging"));
  }
  return withCatalogAuditLog("createSkuPackaging", warehouseId, userId, () =>
    createPackagingUseCases(buildDefaultCatalogPorts()).createSkuPackaging(
      userId,
      warehouseId,
      skuId,
      input,
    ),
  );
}

export async function updateSkuPackaging(
  userId: string,
  warehouseId: string,
  packagingId: string,
  input: SaveSkuPackagingInput,
) {
  if (!validateIds(userId, warehouseId, packagingId)) {
    return err(createCatalogNotFoundError("SKU Packaging"));
  }
  return withCatalogAuditLog("updateSkuPackaging", warehouseId, userId, () =>
    createPackagingUseCases(buildDefaultCatalogPorts()).updateSkuPackaging(
      userId,
      warehouseId,
      packagingId,
      input,
    ),
  );
}

export async function deactivateSkuPackaging(
  userId: string,
  warehouseId: string,
  packagingId: string,
) {
  if (!validateIds(userId, warehouseId, packagingId)) {
    return err(createCatalogNotFoundError("SKU Packaging"));
  }
  return withCatalogAuditLog("deactivateSkuPackaging", warehouseId, userId, () =>
    createPackagingUseCases(buildDefaultCatalogPorts()).deactivateSkuPackaging(
      userId,
      warehouseId,
      packagingId,
    ),
  );
}

export async function reactivateSkuPackaging(
  userId: string,
  warehouseId: string,
  packagingId: string,
) {
  if (!validateIds(userId, warehouseId, packagingId)) {
    return err(createCatalogNotFoundError("SKU Packaging"));
  }
  return withCatalogAuditLog("reactivateSkuPackaging", warehouseId, userId, () =>
    createPackagingUseCases(buildDefaultCatalogPorts()).reactivateSkuPackaging(
      userId,
      warehouseId,
      packagingId,
    ),
  );
}

export async function deleteSkuPackaging(userId: string, warehouseId: string, packagingId: string) {
  if (!validateIds(userId, warehouseId, packagingId)) {
    return err(createCatalogNotFoundError("SKU Packaging"));
  }
  return withCatalogAuditLog("deleteSkuPackaging", warehouseId, userId, () =>
    createPackagingUseCases(buildDefaultCatalogPorts()).deleteSkuPackaging(
      userId,
      warehouseId,
      packagingId,
    ),
  );
}

export async function createBatch(
  userId: string,
  warehouseId: string,
  skuId: string,
  input: CreateBatchInput,
) {
  if (!validateIds(userId, warehouseId, skuId)) {
    return err(createCatalogNotFoundError("Batch"));
  }
  return withCatalogAuditLog("createBatch", warehouseId, userId, () =>
    createBatchUseCases(buildDefaultCatalogPorts()).createBatch(userId, warehouseId, skuId, input),
  );
}

export async function updateBatchDates(
  userId: string,
  warehouseId: string,
  batchId: string,
  input: UpdateBatchDatesInput,
) {
  if (!validateIds(userId, warehouseId, batchId)) {
    return err(createCatalogNotFoundError("Batch"));
  }
  return withCatalogAuditLog("updateBatchDates", warehouseId, userId, () =>
    createBatchUseCases(buildDefaultCatalogPorts()).updateBatchDates(
      userId,
      warehouseId,
      batchId,
      input,
    ),
  );
}

export async function deleteBatch(userId: string, warehouseId: string, batchId: string) {
  if (!validateIds(userId, warehouseId, batchId)) {
    return err(createCatalogNotFoundError("Batch"));
  }
  return withCatalogAuditLog("deleteBatch", warehouseId, userId, () =>
    createBatchUseCases(buildDefaultCatalogPorts()).deleteBatch(userId, warehouseId, batchId),
  );
}

export async function placeBatchHold(
  userId: string,
  warehouseId: string,
  batchId: string,
  input: { readonly reasonCode: string; readonly note?: string | null },
) {
  if (!validateIds(userId, warehouseId, batchId)) {
    return err(createCatalogNotFoundError("Batch"));
  }
  return withCatalogAuditLog("placeBatchHold", warehouseId, userId, () =>
    createBatchHoldUseCases(buildDefaultCatalogPorts()).placeBatchHold(
      userId,
      warehouseId,
      batchId,
      input,
    ),
  );
}

export async function releaseBatchHold(
  userId: string,
  warehouseId: string,
  batchId: string,
  input: { readonly reasonCode: string; readonly note?: string | null },
) {
  if (!validateIds(userId, warehouseId, batchId)) {
    return err(createCatalogNotFoundError("Batch"));
  }
  return withCatalogAuditLog("releaseBatchHold", warehouseId, userId, () =>
    createBatchHoldUseCases(buildDefaultCatalogPorts()).releaseBatchHold(
      userId,
      warehouseId,
      batchId,
      input,
    ),
  );
}

export async function listPartners(
  userId: string,
  warehouseId: string,
  filters: {
    readonly roleType?: PartnerRoleType;
    readonly isActive?: boolean;
    readonly search?: string;
    readonly after?: string;
    readonly limit: number;
  },
) {
  if (!validateIds(userId, warehouseId)) {
    return err(createCatalogNotFoundError("Partner"));
  }
  return createCatalogQueries(buildDefaultCatalogPorts()).listPartners(
    userId,
    warehouseId,
    filters,
  );
}

export async function createPartner(
  userId: string,
  warehouseId: string,
  input: CreatePartnerInput,
) {
  if (!validateIds(userId, warehouseId)) {
    return err(createCatalogNotFoundError("Partner"));
  }
  return withCatalogAuditLog("createPartner", warehouseId, userId, () =>
    createPartnerUseCases(buildDefaultCatalogPorts()).createPartner(userId, warehouseId, input),
  );
}

export async function updatePartner(
  userId: string,
  warehouseId: string,
  partnerId: string,
  input: UpdatePartnerInput,
) {
  if (!validateIds(userId, warehouseId, partnerId)) {
    return err(createCatalogNotFoundError("Partner"));
  }
  return withCatalogAuditLog("updatePartner", warehouseId, userId, () =>
    createPartnerUseCases(buildDefaultCatalogPorts()).updatePartner(
      userId,
      warehouseId,
      partnerId,
      input,
    ),
  );
}

export async function deactivatePartner(userId: string, warehouseId: string, partnerId: string) {
  if (!validateIds(userId, warehouseId, partnerId)) {
    return err(createCatalogNotFoundError("Partner"));
  }
  return withCatalogAuditLog("deactivatePartner", warehouseId, userId, () =>
    createPartnerUseCases(buildDefaultCatalogPorts()).deactivatePartner(
      userId,
      warehouseId,
      partnerId,
    ),
  );
}

export async function reactivatePartner(userId: string, warehouseId: string, partnerId: string) {
  if (!validateIds(userId, warehouseId, partnerId)) {
    return err(createCatalogNotFoundError("Partner"));
  }
  return withCatalogAuditLog("reactivatePartner", warehouseId, userId, () =>
    createPartnerUseCases(buildDefaultCatalogPorts()).reactivatePartner(
      userId,
      warehouseId,
      partnerId,
    ),
  );
}

export async function deletePartner(userId: string, warehouseId: string, partnerId: string) {
  if (!validateIds(userId, warehouseId, partnerId)) {
    return err(createCatalogNotFoundError("Partner"));
  }
  return withCatalogAuditLog("deletePartner", warehouseId, userId, () =>
    createPartnerUseCases(buildDefaultCatalogPorts()).deletePartner(userId, warehouseId, partnerId),
  );
}

export async function ensureOrCreateBatchInTx(
  transaction: DatabaseTransaction,
  input: {
    readonly warehouseId: string;
    readonly skuId: string;
    readonly batchNumber: string;
    readonly expiryDate: string | null;
  },
): Promise<Result<BatchDto, AppError>> {
  const normalizedBatch = input.batchNumber.trim();
  if (!normalizedBatch) {
    return err({
      code: "VALIDATION_ERROR",
      message: "Batch code is required.",
      details: { field: "batchCode" },
    });
  }
  const batchRepository = new BatchRepository();
  const existing = await batchRepository.findByBatchNumberInTxForUpdate(
    transaction,
    input.warehouseId,
    input.skuId,
    normalizedBatch,
  );
  if (existing) {
    if ((existing.expiryDate ?? null) !== (input.expiryDate ?? null)) {
      return err({
        code: "CONFLICT",
        message: "Batch already exists in this warehouse with a different expiry date.",
        details: {
          field: "expiryDate",
          existingExpiryDate: existing.expiryDate,
          submittedExpiryDate: input.expiryDate,
        },
      });
    }
    return { ok: true, value: existing };
  }

  const created = await batchRepository.insertBatch(transaction, {
    id: generateUuidV7(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchNumber: normalizedBatch,
    manufacturedDate: null,
    expiryDate: input.expiryDate,
  });
  return { ok: true, value: created };
}

export type {
  ActiveSkuQuotaSummary,
  BatchDto,
  BatchHoldEventDto,
  BatchHoldTransitionResult,
  BatchWithHoldHistoryDto,
  CatalogUsagePort,
  CreateBatchInput,
  CreatePartnerInput,
  CreateSkuInput,
  PackagingUsageLockFlags,
  PartnerDirectoryPageDto,
  PartnerDto,
  SaveSkuPackagingInput,
  SkuCategoryDto,
  SkuCategorySummaryDto,
  SkuDetailDto,
  SkuDirectoryListItemDto,
  SkuDirectoryPageDto,
  SkuDto,
  SkuPackagingDto,
  SkuUsageLockFlags,
  ThumbnailUploadPayload,
  UpdateBatchDatesInput,
  UpdatePartnerInput,
  UpdateSkuInput,
};
export { noopCatalogUsageProvider };
