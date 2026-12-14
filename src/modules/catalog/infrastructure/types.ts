import type { BaseUom, BatchHoldReasonCode, PartnerRoleType } from "../domain";

export interface DirectoryCursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
}

export interface SkuCategoryEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SkuCategorySummaryEntity extends SkuCategoryEntity {
  readonly skuCount: number;
}

export interface SkuEntity {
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

export interface SkuDirectoryItemEntity extends SkuEntity {
  readonly categoryName: string | null;
  readonly packagingCount: number;
  readonly activeBatchCount: number;
  readonly heldBatchCount: number;
}

export interface SkuDirectoryFilters {
  readonly categoryId?: string;
  readonly isActive?: boolean;
  readonly trackBatches?: boolean;
  readonly isHeld?: boolean;
  readonly search?: string;
  readonly after?: string;
  readonly limit: number;
}

export interface SkuPackagingEntity {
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

export interface BatchEntity {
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

export interface BatchHoldEventEntity {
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

export interface PartnerEntity {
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

export interface PartnerDirectoryFilters {
  readonly roleType?: PartnerRoleType;
  readonly isActive?: boolean;
  readonly search?: string;
  readonly after?: string;
  readonly limit: number;
}
