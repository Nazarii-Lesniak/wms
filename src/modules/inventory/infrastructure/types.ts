import type { DatabaseTransaction } from "@/shared/db/transaction";
import type {
  ExpectedCommitmentStatus,
  LedgerLocationType,
  MovementKind,
  PutawayRuleKind,
  QualityStatus,
  QuantLocationType,
  ReasonCode,
} from "../domain";

export function toDrizzleTransaction(transaction: unknown): DatabaseTransaction {
  return transaction as DatabaseTransaction;
}

export interface DirectoryCursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
  readonly prevCursor: string | null;
}

export interface PutawayRuleEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly ruleKind: PutawayRuleKind;
  readonly staticBinId: string | null;
  readonly skuId: string | null;
  readonly skuCategoryId: string | null;
  readonly targetZoneId: string | null;
  readonly minTierLevel: number | null;
  readonly maxTierLevel: number | null;
  readonly allowMixedSku: boolean;
  readonly allowMixedBatch: boolean;
  readonly priorityRank: number;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StockQuantEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly locationType: QuantLocationType;
  readonly locationId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantityOnHand: number;
  readonly quantityAllocated: number;
  readonly quantityAvailable: number;
  readonly quantityExpected: number;
  readonly earliestReceiptAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StockLedgerEntryEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantity: number;
  readonly fromLocationType: LedgerLocationType;
  readonly fromLocationId: string | null;
  readonly toLocationType: LedgerLocationType;
  readonly toLocationId: string | null;
  readonly movementKind: MovementKind;
  readonly reasonCode: ReasonCode | null;
  readonly reasonExplanation: string | null;
  readonly putawayRuleId: string | null;
  readonly operationReference: string | null;
  readonly actorUserId: string;
  readonly createdAt: Date;
}

export interface ExpectedCommitmentEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantity: number;
  readonly putawayRuleId: string | null;
  readonly sourceReference: string;
  readonly status: ExpectedCommitmentStatus;
  readonly isUnplaced: boolean;
  readonly createdByUserId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BoundaryTotalsSummary {
  readonly externalSupplierNet: number;
  readonly lostAndFoundNet: number;
  readonly shippedNet: number;
  readonly netBoundaryOffset: number;
}

export interface ReconciliationSummary {
  readonly physicalAndCartOnHandTotal: number;
  readonly netBoundaryLedgerDelta: number;
  readonly discrepancy: number;
}

export interface StockQuantListFilters {
  readonly skuId?: string;
  readonly batchId?: string;
  readonly zoneId?: string;
  readonly binId?: string;
  readonly locationType?: QuantLocationType;
  readonly qualityStatus?: QualityStatus;
  readonly unplacedOnly?: boolean;
  readonly search?: string;
  readonly after?: string;
  readonly before?: string;
  readonly limit: number;
}

export interface StockQuantDirectoryItem extends StockQuantEntity {
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly batchNumber: string | null;
  readonly batchExpiryDate: string | null;
  readonly isBatchHeld: boolean;
  readonly binCanonicalAddress: string | null;
  readonly zoneId: string | null;
  readonly zoneCode: string | null;
  readonly zoneType: string | null;
  readonly isBinFrozen: boolean;
  readonly hasUnplacedCommitment: boolean;
}

export interface StockLedgerListFilters {
  readonly skuId?: string;
  readonly batchId?: string;
  readonly binId?: string;
  readonly locationId?: string;
  readonly locationType?: LedgerLocationType;
  readonly movementKind?: MovementKind;
  readonly qualityStatus?: QualityStatus;
  readonly reasonCode?: ReasonCode;
  readonly search?: string;
  readonly after?: string;
  readonly before?: string;
  readonly limit: number;
}

export interface StockLedgerDirectoryItem extends StockLedgerEntryEntity {
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly batchNumber: string | null;
  readonly fromBinCanonicalAddress: string | null;
  readonly toBinCanonicalAddress: string | null;
  readonly actorDisplayName: string | null;
}

export interface PutawayRuleListFilters {
  readonly ruleKind?: PutawayRuleKind;
  readonly isActive?: boolean;
  readonly skuId?: string;
  readonly skuCategoryId?: string;
  readonly staticBinId?: string;
  readonly search?: string;
  readonly after?: string;
  readonly before?: string;
  readonly limit: number;
}

export interface PutawayRuleDirectoryItem extends PutawayRuleEntity {
  readonly staticBinCanonicalAddress: string | null;
  readonly skuCode: string | null;
  readonly skuName: string | null;
  readonly skuCategoryName: string | null;
  readonly targetZoneCode: string | null;
  readonly targetZoneName: string | null;
}
