import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  CATALOG_ERROR_REASONS,
  type CatalogCapabilities,
  createCatalogNotFoundError,
  type PartnerRoleType,
  resolveActiveSkuCap,
  resolveCatalogCapabilities,
} from "../domain";
import type {
  BatchDto,
  BatchHoldEventDto,
  CatalogAppPorts,
  DirectoryCursorPageDto,
  PartnerDto,
  SkuCategorySummaryDto,
  SkuDirectoryItemDto,
  SkuDto,
  SkuPackagingDto,
} from "./ports";

export interface ActiveSkuQuotaSummary {
  readonly activeSkuCount: number;
  readonly activeSkuCap: 200 | 500;
  readonly remainingActiveSkus: number;
  readonly isSandbox: boolean;
}

export interface SkuDirectoryListItemDto extends SkuDirectoryItemDto {
  readonly thumbnailUrl: string | null;
}

export interface SkuDirectoryPageDto {
  readonly items: readonly SkuDirectoryListItemDto[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
  readonly quotaSummary: ActiveSkuQuotaSummary;
  readonly capabilities: CatalogCapabilities;
}

export interface BatchWithHoldHistoryDto {
  readonly batch: BatchDto;
  readonly holdHistory: readonly BatchHoldEventDto[];
}

export interface SkuUsageLockFlags {
  readonly baseUomLocked: boolean;
  readonly trackingFlagsLocked: boolean;
  readonly barcodeLocked: boolean;
}

export interface PackagingUsageLockFlags {
  readonly multiplierLocked: boolean;
  readonly barcodeLocked: boolean;
}

export interface SkuDetailDto {
  readonly sku: SkuDto;
  readonly categoryName: string | null;
  readonly thumbnailUrl: string | null;
  readonly packagingTiers: readonly SkuPackagingDto[];
  readonly batches: readonly BatchWithHoldHistoryDto[];
  readonly usageFlags: SkuUsageLockFlags;
  readonly packagingLocks: Readonly<Record<string, PackagingUsageLockFlags>>;
  readonly capabilities: CatalogCapabilities;
  readonly quotaSummary: ActiveSkuQuotaSummary;
}

export interface PartnerDirectoryPageDto extends DirectoryCursorPageDto<PartnerDto> {
  readonly capabilities: CatalogCapabilities;
}

export function createCatalogQueries(ports: CatalogAppPorts) {
  async function requireReader(
    userId: string,
    warehouseId: string,
  ): Promise<
    Result<{ readonly isSandbox: boolean; readonly capabilities: CatalogCapabilities }, AppError>
  > {
    const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
    if (!memberResult.ok) {
      return memberResult;
    }
    const capabilities = resolveCatalogCapabilities(memberResult.value.activeRole);
    if (!capabilities.canRead) {
      return err(
        createAppError("FORBIDDEN", "Active warehouse role required to read catalog.", {
          reason: CATALOG_ERROR_REASONS.RESOURCE_NOT_FOUND,
        }),
      );
    }
    return ok({ isSandbox: memberResult.value.isSandbox, capabilities });
  }

  return {
    async listSkuCategories(
      userId: string,
      warehouseId: string,
    ): Promise<
      Result<
        {
          readonly items: readonly SkuCategorySummaryDto[];
          readonly capabilities: CatalogCapabilities;
        },
        AppError
      >
    > {
      const auth = await requireReader(userId, warehouseId);
      if (!auth.ok) {
        return auth;
      }
      const items = await ports.categories.listByWarehouse(warehouseId);
      return ok({ items, capabilities: auth.value.capabilities });
    },

    async listSkus(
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
    ): Promise<Result<SkuDirectoryPageDto, AppError>> {
      const auth = await requireReader(userId, warehouseId);
      if (!auth.ok) {
        return auth;
      }

      const [page, activeSkuCount] = await Promise.all([
        ports.skus.listDirectory(warehouseId, filters),
        ports.skus.countActiveSkusReadOnly(warehouseId),
      ]);
      const activeSkuCap = resolveActiveSkuCap(auth.value.isSandbox);

      return ok({
        items: page.items.map((item) => ({
          ...item,
          thumbnailUrl: item.thumbnailKey ? ports.storage.getPublicUrl(item.thumbnailKey) : null,
        })),
        hasNext: page.hasNext,
        hasPrev: page.hasPrev,
        nextCursor: page.nextCursor,
        quotaSummary: {
          activeSkuCount,
          activeSkuCap,
          remainingActiveSkus: Math.max(0, activeSkuCap - activeSkuCount),
          isSandbox: auth.value.isSandbox,
        },
        capabilities: auth.value.capabilities,
      });
    },

    async getSkuDetail(
      userId: string,
      warehouseId: string,
      skuId: string,
    ): Promise<Result<SkuDetailDto, AppError>> {
      const auth = await requireReader(userId, warehouseId);
      if (!auth.ok) {
        return auth;
      }

      const [skuFound, packagingTiers, skuBatches, activeSkuCount] = await Promise.all([
        ports.skus.findByIdReadOnly(warehouseId, skuId),
        ports.packaging.listBySku(warehouseId, skuId),
        ports.batches.listBySku(warehouseId, skuId),
        ports.skus.countActiveSkusReadOnly(warehouseId),
      ]);

      if (!skuFound) {
        return err(createCatalogNotFoundError("SKU"));
      }

      const batchesWithHistory = await Promise.all(
        skuBatches.map(async (batch) => ({
          batch,
          holdHistory: await ports.batchHoldEvents.listByBatch(warehouseId, batch.id),
        })),
      );

      const { usageFlags, packagingLocks } = await ports.runInTransaction(async (transaction) => {
        const [skuUsage, tierUsages] = await Promise.all([
          ports.usageProvider.inspectSkuUsage(transaction, warehouseId, skuId),
          Promise.all(
            packagingTiers.map(async (tier) => ({
              tierId: tier.id,
              usage: await ports.usageProvider.inspectPackagingUsage(
                transaction,
                warehouseId,
                tier.id,
              ),
            })),
          ),
        ]);

        const hasSkuStockOrDocs =
          skuUsage.hasStockOrLedgerReferences || skuUsage.hasDocumentReferences;
        const computedUsageFlags: SkuUsageLockFlags = {
          baseUomLocked: packagingTiers.length > 0 || skuBatches.length > 0 || hasSkuStockOrDocs,
          trackingFlagsLocked: skuBatches.length > 0 || hasSkuStockOrDocs,
          barcodeLocked: hasSkuStockOrDocs,
        };

        const computedPackagingLocks: Record<string, PackagingUsageLockFlags> = {};
        for (const item of tierUsages) {
          const locked = item.usage.hasStockOrLedgerReferences || item.usage.hasDocumentReferences;
          computedPackagingLocks[item.tierId] = {
            multiplierLocked: locked,
            barcodeLocked: locked,
          };
        }

        return {
          usageFlags: computedUsageFlags,
          packagingLocks: computedPackagingLocks,
        };
      });

      const activeSkuCap = resolveActiveSkuCap(auth.value.isSandbox);

      return ok({
        sku: skuFound.sku,
        categoryName: skuFound.categoryName,
        thumbnailUrl: skuFound.sku.thumbnailKey
          ? ports.storage.getPublicUrl(skuFound.sku.thumbnailKey)
          : null,
        packagingTiers,
        batches: batchesWithHistory,
        usageFlags,
        packagingLocks,
        capabilities: auth.value.capabilities,
        quotaSummary: {
          activeSkuCount,
          activeSkuCap,
          remainingActiveSkus: Math.max(0, activeSkuCap - activeSkuCount),
          isSandbox: auth.value.isSandbox,
        },
      });
    },

    async listPartners(
      userId: string,
      warehouseId: string,
      filters: {
        readonly roleType?: PartnerRoleType;
        readonly isActive?: boolean;
        readonly search?: string;
        readonly after?: string;
        readonly limit: number;
      },
    ): Promise<Result<PartnerDirectoryPageDto, AppError>> {
      const auth = await requireReader(userId, warehouseId);
      if (!auth.ok) {
        return auth;
      }

      const page = await ports.partners.listDirectory(warehouseId, filters);
      return ok({
        ...page,
        capabilities: auth.value.capabilities,
      });
    },
  };
}
