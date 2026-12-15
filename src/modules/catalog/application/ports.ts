import type { AppError, Result } from "@/shared/errors";
import type { StoragePort } from "@/shared/storage";
import type { BaseUom, BatchHoldReasonCode, PartnerRoleType } from "../domain";

export interface SkuUsageSnapshot {
  readonly hasActiveStock: boolean;
  readonly hasOpenDocuments: boolean;
  readonly hasStockOrLedgerReferences: boolean;
  readonly hasDocumentReferences: boolean;
  readonly hasPutawayRuleReferences?: boolean;
}

export interface PackagingUsageSnapshot {
  readonly hasStockOrLedgerReferences: boolean;
  readonly hasDocumentReferences: boolean;
}

export interface BatchUsageSnapshot {
  readonly hasStockOrLedgerReferences: boolean;
  readonly hasDocumentReferences: boolean;
  readonly activeAllocationsCount: number;
  readonly openPickingTasksCount: number;
}

export interface PartnerUsageSnapshot {
  readonly hasInboundAsnReferences: boolean;
  readonly hasOutboundOrderReferences: boolean;
}

export interface CatalogUsagePort {
  inspectSkuUsage(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<SkuUsageSnapshot>;
  inspectPackagingUsage(
    transaction: unknown,
    warehouseId: string,
    packagingId: string,
  ): Promise<PackagingUsageSnapshot>;
  inspectBatchUsage(
    transaction: unknown,
    warehouseId: string,
    batchId: string,
  ): Promise<BatchUsageSnapshot>;
  inspectPartnerUsage(
    transaction: unknown,
    warehouseId: string,
    partnerId: string,
  ): Promise<PartnerUsageSnapshot>;
  inspectCategoryUsageInTx?(
    transaction: unknown,
    warehouseId: string,
    categoryId: string,
  ): Promise<{ readonly hasPutawayRuleReferences: boolean }>;
  validateSkuMetricsUpdateInTx?(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
    proposedMetrics: {
      readonly weightKg: number | null;
      readonly lengthCm: number | null;
      readonly widthCm: number | null;
      readonly heightCm: number | null;
    },
  ): Promise<{
    readonly valid: boolean;
    readonly conflictingBinAddress?: string;
    readonly reason?: string;
  }>;
}

/**
 * Default Wave 3 usage adapter (ADR-0003): reports zero downstream stock or document
 * references until Steps 5-7 (`inventory`, `inbound`, `outbound`) inject live providers.
 */
export const noopCatalogUsageProvider: CatalogUsagePort = {
  async inspectSkuUsage() {
    return {
      hasActiveStock: false,
      hasOpenDocuments: false,
      hasStockOrLedgerReferences: false,
      hasDocumentReferences: false,
    };
  },
  async inspectPackagingUsage() {
    return {
      hasStockOrLedgerReferences: false,
      hasDocumentReferences: false,
    };
  },
  async inspectBatchUsage() {
    return {
      hasStockOrLedgerReferences: false,
      hasDocumentReferences: false,
      activeAllocationsCount: 0,
      openPickingTasksCount: 0,
    };
  },
  async inspectPartnerUsage() {
    return {
      hasInboundAsnReferences: false,
      hasOutboundOrderReferences: false,
    };
  },
};

export interface WarehouseMemberContext {
  readonly warehouseId: string;
  readonly activeRole: string;
  readonly isSandbox: boolean;
}

export interface DirectoryCursorPageDto<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
}

export interface SkuCategoryDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SkuCategorySummaryDto extends SkuCategoryDto {
  readonly skuCount: number;
}

export interface SkuDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly categoryId: string | null;
  readonly skuCode: string;
  readonly name: string;
  readonly description: string | null;
  readonly baseUom: BaseUom;
  readonly barcode: string | null;
  readonly weightKg: number | null;
  readonly lengthCm: number | null;
  readonly widthCm: number | null;
  readonly heightCm: number | null;
  readonly trackBatches: boolean;
  readonly requiresExpiry: boolean;
  readonly thumbnailKey: string | null;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SkuDirectoryItemDto extends SkuDto {
  readonly categoryName: string | null;
  readonly packagingCount: number;
  readonly activeBatchCount: number;
  readonly heldBatchCount: number;
}

export interface SkuPackagingDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly tierName: string;
  readonly baseUomMultiplier: number;
  readonly barcode: string | null;
  readonly weightKg: number | null;
  readonly lengthCm: number | null;
  readonly widthCm: number | null;
  readonly heightCm: number | null;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BatchDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchNumber: string;
  readonly manufacturedDate: string | null;
  readonly expiryDate: string | null;
  readonly isHeld: boolean;
  readonly currentHoldReasonCode: BatchHoldReasonCode | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BatchHoldEventDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly batchId: string;
  readonly actorUserId: string | null;
  readonly actorDisplayName: string | null;
  readonly action: "hold" | "release";
  readonly reasonCode: string;
  readonly note: string | null;
  readonly createdAt: Date;
}

export interface PartnerDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly partnerCode: string;
  readonly name: string;
  readonly roleType: PartnerRoleType;
  readonly contactName: string | null;
  readonly workEmail: string | null;
  readonly businessPhone: string | null;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CatalogAppPorts {
  generateId(): string;
  runInTransaction<TResult>(work: (transaction: unknown) => Promise<TResult>): Promise<TResult>;
  requireWarehouseMember(
    userId: string,
    warehouseId: string,
  ): Promise<Result<WarehouseMemberContext, AppError>>;
  lockWarehouseForUpdate(
    transaction: unknown,
    warehouseId: string,
  ): Promise<{ readonly id: string; readonly isSandbox: boolean } | null>;
  hasBinCanonicalAddressInTx(
    transaction: unknown,
    warehouseId: string,
    normalizedBarcode: string,
  ): Promise<boolean>;
  readonly usageProvider: CatalogUsagePort;
  readonly storage: StoragePort;
  readonly uploadRateLimit: {
    consumeUploadAttempt(
      accountHolderId: string,
      now?: Date,
    ): Promise<{
      readonly allowed: boolean;
      readonly retryAfterSeconds: number;
      readonly remainingAttempts: number;
    }>;
  };
  readonly categories: {
    listByWarehouse(warehouseId: string): Promise<readonly SkuCategorySummaryDto[]>;
    findByIdInTx(
      transaction: unknown,
      warehouseId: string,
      categoryId: string,
    ): Promise<SkuCategoryDto | null>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      categoryId: string,
    ): Promise<SkuCategoryDto | null>;
    existsByNameCaseInsensitiveInTx(
      transaction: unknown,
      warehouseId: string,
      name: string,
      excludeCategoryId?: string,
    ): Promise<boolean>;
    countSkusInCategoryInTx(
      transaction: unknown,
      warehouseId: string,
      categoryId: string,
    ): Promise<number>;
    insertCategory(
      transaction: unknown,
      input: { readonly id: string; readonly warehouseId: string; readonly name: string },
    ): Promise<SkuCategoryDto>;
    updateCategoryName(
      transaction: unknown,
      warehouseId: string,
      categoryId: string,
      name: string,
    ): Promise<SkuCategoryDto | null>;
    updateCategoryActiveState(
      transaction: unknown,
      warehouseId: string,
      categoryId: string,
      isActive: boolean,
    ): Promise<SkuCategoryDto | null>;
    deleteCategory(transaction: unknown, warehouseId: string, categoryId: string): Promise<boolean>;
  };
  readonly skus: {
    listDirectory(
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
    ): Promise<DirectoryCursorPageDto<SkuDirectoryItemDto>>;
    findByIdReadOnly(
      warehouseId: string,
      skuId: string,
    ): Promise<{ readonly sku: SkuDto; readonly categoryName: string | null } | null>;
    findByIdInTx(transaction: unknown, warehouseId: string, skuId: string): Promise<SkuDto | null>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
    ): Promise<SkuDto | null>;
    countActiveSkusReadOnly(warehouseId: string): Promise<number>;
    countActiveSkusInTx(transaction: unknown, warehouseId: string): Promise<number>;
    existsBySkuCodeInTx(
      transaction: unknown,
      warehouseId: string,
      skuCode: string,
      excludeSkuId?: string,
    ): Promise<boolean>;
    existsCatalogBarcodeInTx(
      transaction: unknown,
      warehouseId: string,
      normalizedBarcode: string,
      excludeTarget?: { readonly skuId?: string; readonly skuPackagingId?: string },
    ): Promise<boolean>;
    getChildCountsInTx(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
    ): Promise<{ readonly packagingCount: number; readonly batchCount: number }>;
    insertSku(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly categoryId: string | null;
        readonly skuCode: string;
        readonly name: string;
        readonly description: string | null;
        readonly baseUom: BaseUom;
        readonly barcode: string | null;
        readonly weightKg: string | null;
        readonly lengthCm: string | null;
        readonly widthCm: string | null;
        readonly heightCm: string | null;
        readonly trackBatches: boolean;
        readonly requiresExpiry: boolean;
        readonly thumbnailKey: string | null;
      },
    ): Promise<SkuDto>;
    updateSku(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
      input: {
        readonly categoryId: string | null;
        readonly name: string;
        readonly description: string | null;
        readonly baseUom: BaseUom;
        readonly barcode: string | null;
        readonly weightKg: string | null;
        readonly lengthCm: string | null;
        readonly widthCm: string | null;
        readonly heightCm: string | null;
        readonly trackBatches: boolean;
        readonly requiresExpiry: boolean;
        readonly thumbnailKey: string | null;
      },
    ): Promise<SkuDto | null>;
    updateSkuActiveState(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
      isActive: boolean,
    ): Promise<SkuDto | null>;
    deleteSku(transaction: unknown, warehouseId: string, skuId: string): Promise<boolean>;
  };
  readonly packaging: {
    listBySku(warehouseId: string, skuId: string): Promise<readonly SkuPackagingDto[]>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      packagingId: string,
    ): Promise<SkuPackagingDto | null>;
    existsTierNameCaseInsensitiveInTx(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
      tierName: string,
      excludePackagingId?: string,
    ): Promise<boolean>;
    insertPackaging(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly skuId: string;
        readonly tierName: string;
        readonly baseUomMultiplier: number;
        readonly barcode: string | null;
        readonly weightKg: string | null;
        readonly lengthCm: string | null;
        readonly widthCm: string | null;
        readonly heightCm: string | null;
      },
    ): Promise<SkuPackagingDto>;
    updatePackaging(
      transaction: unknown,
      warehouseId: string,
      packagingId: string,
      input: {
        readonly tierName: string;
        readonly baseUomMultiplier: number;
        readonly barcode: string | null;
        readonly weightKg: string | null;
        readonly lengthCm: string | null;
        readonly widthCm: string | null;
        readonly heightCm: string | null;
      },
    ): Promise<SkuPackagingDto | null>;
    updatePackagingActiveState(
      transaction: unknown,
      warehouseId: string,
      packagingId: string,
      isActive: boolean,
    ): Promise<SkuPackagingDto | null>;
    deletePackaging(
      transaction: unknown,
      warehouseId: string,
      packagingId: string,
    ): Promise<boolean>;
  };
  readonly batches: {
    listBySku(warehouseId: string, skuId: string): Promise<readonly BatchDto[]>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      batchId: string,
    ): Promise<BatchDto | null>;
    existsByBatchNumberInTx(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
      batchNumber: string,
    ): Promise<boolean>;
    insertBatch(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly skuId: string;
        readonly batchNumber: string;
        readonly manufacturedDate: string | null;
        readonly expiryDate: string | null;
      },
    ): Promise<BatchDto>;
    updateBatchDates(
      transaction: unknown,
      warehouseId: string,
      batchId: string,
      input: {
        readonly manufacturedDate: string | null;
        readonly expiryDate: string | null;
      },
    ): Promise<BatchDto | null>;
    updateHoldState(
      transaction: unknown,
      warehouseId: string,
      batchId: string,
      input: {
        readonly isHeld: boolean;
        readonly currentHoldReasonCode: BatchHoldReasonCode | null;
      },
    ): Promise<BatchDto | null>;
    deleteBatch(transaction: unknown, warehouseId: string, batchId: string): Promise<boolean>;
  };
  readonly batchHoldEvents: {
    listByBatch(warehouseId: string, batchId: string): Promise<readonly BatchHoldEventDto[]>;
    hasHoldHistory(transaction: unknown, warehouseId: string, batchId: string): Promise<boolean>;
    insertEvent(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly batchId: string;
        readonly actorUserId: string;
        readonly action: "hold" | "release";
        readonly reasonCode: string;
        readonly note: string | null;
      },
    ): Promise<BatchHoldEventDto>;
  };
  readonly partners: {
    listDirectory(
      warehouseId: string,
      filters: {
        readonly roleType?: PartnerRoleType;
        readonly isActive?: boolean;
        readonly search?: string;
        readonly after?: string;
        readonly limit: number;
      },
    ): Promise<DirectoryCursorPageDto<PartnerDto>>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      partnerId: string,
    ): Promise<PartnerDto | null>;
    existsByPartnerCodeInTx(
      transaction: unknown,
      warehouseId: string,
      partnerCode: string,
      excludePartnerId?: string,
    ): Promise<boolean>;
    insertPartner(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly partnerCode: string;
        readonly name: string;
        readonly roleType: PartnerRoleType;
        readonly contactName: string | null;
        readonly workEmail: string | null;
        readonly businessPhone: string | null;
      },
    ): Promise<PartnerDto>;
    updatePartner(
      transaction: unknown,
      warehouseId: string,
      partnerId: string,
      input: {
        readonly name: string;
        readonly roleType: PartnerRoleType;
        readonly contactName: string | null;
        readonly workEmail: string | null;
        readonly businessPhone: string | null;
      },
    ): Promise<PartnerDto | null>;
    updatePartnerActiveState(
      transaction: unknown,
      warehouseId: string,
      partnerId: string,
      isActive: boolean,
    ): Promise<PartnerDto | null>;
    deletePartner(transaction: unknown, warehouseId: string, partnerId: string): Promise<boolean>;
  };
}
