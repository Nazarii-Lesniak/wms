import { type AppError, ok, type Result } from "@/shared/errors";
import type {
  ExpectedCommitmentStatus,
  FefoFifoCandidateQuant,
  LedgerLocationType,
  MovementKind,
  PutawayCandidateBin,
  PutawayRuleKind,
  PutawayStorageMode,
  PutawayZoneType,
  QualityStatus,
  QuantLocationType,
  ReasonCode,
  StockQuantLockKey,
} from "../domain";

export interface InventoryWarehouseMemberContext {
  readonly warehouseId: string;
  readonly activeRole: string;
  readonly isSandbox: boolean;
  readonly timezone: string;
}

export interface InventoryZoneRef {
  readonly id: string;
  readonly warehouseId: string;
  readonly code: string;
  readonly displayName: string;
  readonly zoneType: PutawayZoneType;
}

export interface InventoryBinRef {
  readonly id: string;
  readonly warehouseId: string;
  readonly zoneId: string;
  readonly zoneType: PutawayZoneType;
  readonly canonicalAddress: string;
  readonly tierLevel: number;
  readonly storageMode: PutawayStorageMode;
  readonly pickSequence: number | null;
  readonly maxWeightKg: number | null;
  readonly maxLengthCm: number | null;
  readonly maxWidthCm: number | null;
  readonly maxHeightCm: number | null;
  readonly isActive: boolean;
  readonly isFrozen: boolean;
}

export interface InventorySkuRef {
  readonly id: string;
  readonly warehouseId: string;
  readonly categoryId: string | null;
  readonly skuCode: string;
  readonly name: string;
  readonly baseUom: string;
  readonly weightKg: number | null;
  readonly lengthCm: number | null;
  readonly widthCm: number | null;
  readonly heightCm: number | null;
  readonly trackBatches: boolean;
  readonly requiresExpiry: boolean;
  readonly isActive: boolean;
}

export interface InventoryCategoryRef {
  readonly id: string;
  readonly warehouseId: string;
  readonly name: string;
  readonly isActive: boolean;
}

export interface InventoryPackagingRef {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly tierName: string;
  readonly baseUomMultiplier: number;
  readonly isActive: boolean;
}

export interface InventoryBatchRef {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchNumber: string;
  readonly expiryDate: string | null;
  readonly isHeld: boolean;
}

export interface PutawayRuleRecord {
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

export interface StockQuantRecord {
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

export interface StockLedgerRecord {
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

export interface ExpectedCommitmentRecord {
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

export interface ReservationRelocationPort {
  relocateAllocatedStockInTx(
    transaction: unknown,
    input: {
      readonly warehouseId: string;
      readonly sourceBinId: string;
      readonly destinationBinId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly qualityStatus: QualityStatus;
      readonly relocatedQuantity: number;
      readonly actorUserId: string;
    },
  ): Promise<Result<void, AppError>>;
}

export const noopReservationRelocationPort: ReservationRelocationPort = {
  async relocateAllocatedStockInTx() {
    return ok(undefined);
  },
};

export interface StagedPutawayGuardPort {
  getStagedPutawayQuantityInTx(
    transaction: unknown,
    warehouseId: string,
    sourceBinId: string,
    skuId: string,
    batchId: string | null,
  ): Promise<number>;
}

export const noopStagedPutawayGuardPort: StagedPutawayGuardPort = {
  async getStagedPutawayQuantityInTx() {
    return 0;
  },
};

export interface InventoryAppPorts {
  generateId(): string;
  now(): Date;
  runInTransaction<TResult>(work: (transaction: unknown) => Promise<TResult>): Promise<TResult>;
  requireWarehouseMember(
    userId: string,
    warehouseId: string,
  ): Promise<Result<InventoryWarehouseMemberContext, AppError>>;
  lockWarehouseForUpdate(
    transaction: unknown,
    warehouseId: string,
  ): Promise<{
    readonly id: string;
    readonly timezone: string;
    readonly isSandbox: boolean;
  } | null>;
  readonly writeRateLimit: {
    consumeWriteAttempt(
      warehouseId: string,
      userId: string,
      now?: Date,
    ): Promise<{
      readonly allowed: boolean;
      readonly retryAfterSeconds: number;
      readonly remainingAttempts: number;
    }>;
  };
  readonly topology: {
    findZoneByIdInTx(
      transaction: unknown,
      warehouseId: string,
      zoneId: string,
    ): Promise<InventoryZoneRef | null>;
    findBinByIdInTx(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<InventoryBinRef | null>;
    findBinByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<InventoryBinRef | null>;
  };
  readonly catalog: {
    findSkuByIdInTx(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
    ): Promise<InventorySkuRef | null>;
    findCategoryByIdInTx(
      transaction: unknown,
      warehouseId: string,
      categoryId: string,
    ): Promise<InventoryCategoryRef | null>;
    findPackagingByIdInTx(
      transaction: unknown,
      warehouseId: string,
      packagingId: string,
    ): Promise<InventoryPackagingRef | null>;
    findBatchByIdInTx(
      transaction: unknown,
      warehouseId: string,
      batchId: string,
    ): Promise<InventoryBatchRef | null>;
  };
  readonly putawayRules: {
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      ruleId: string,
    ): Promise<PutawayRuleRecord | null>;
    findActiveStaticRuleForBinInTx(
      transaction: unknown,
      warehouseId: string,
      staticBinId: string,
      excludeRuleId?: string,
    ): Promise<PutawayRuleRecord | null>;
    hasActiveStaticRuleForBinAndSkuInTx(
      transaction: unknown,
      warehouseId: string,
      staticBinId: string,
      skuId: string,
    ): Promise<boolean>;
    listActiveForCascadeInTx(
      transaction: unknown,
      warehouseId: string,
    ): Promise<readonly PutawayRuleRecord[]>;
    hasLedgerOrExpectedReferencesInTx(
      transaction: unknown,
      warehouseId: string,
      ruleId: string,
    ): Promise<boolean>;
    insertRule(
      transaction: unknown,
      input: {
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
      },
    ): Promise<PutawayRuleRecord>;
    updateRule(
      transaction: unknown,
      warehouseId: string,
      ruleId: string,
      patch: {
        readonly targetZoneId?: string | null;
        readonly minTierLevel?: number | null;
        readonly maxTierLevel?: number | null;
        readonly allowMixedSku?: boolean;
        readonly allowMixedBatch?: boolean;
        readonly priorityRank?: number;
        readonly isActive?: boolean;
      },
    ): Promise<PutawayRuleRecord | null>;
    deleteRule(transaction: unknown, warehouseId: string, ruleId: string): Promise<boolean>;
  };
  readonly stockQuants: {
    ensureAndLockQuantsInTx(
      transaction: unknown,
      warehouseId: string,
      keys: readonly StockQuantLockKey[],
    ): Promise<readonly StockQuantRecord[]>;
    lockQuantByNaturalKeyIfExistsInTx(
      transaction: unknown,
      warehouseId: string,
      key: StockQuantLockKey,
    ): Promise<StockQuantRecord | null>;
    updateQuantBalancesInTx(
      transaction: unknown,
      warehouseId: string,
      quantId: string,
      patch: {
        readonly quantityOnHand: number;
        readonly quantityAllocated: number;
        readonly quantityExpected: number;
        readonly earliestReceiptAt: Date | null;
      },
    ): Promise<StockQuantRecord>;
    listFefoCandidatesInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
    ): Promise<readonly FefoFifoCandidateQuant[]>;
    listFefoCandidatesReadOnly(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
    ): Promise<readonly FefoFifoCandidateQuant[]>;
    listPutawayCandidateBinsInTx(
      transaction: unknown,
      warehouseId: string,
    ): Promise<readonly PutawayCandidateBin[]>;
    getBinLoadTotalsInTx(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<{ readonly existingWeightKg: number; readonly hasUnweighedStock: boolean }>;
    hasNonEmptyCartInTx?(
      transaction: unknown,
      warehouseId: string,
      userId: string,
    ): Promise<boolean>;
  };
  readonly stockLedger: {
    insertEntryInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: QualityStatus;
        readonly sourceQualityStatus?: QualityStatus | null;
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
      },
    ): Promise<StockLedgerRecord>;
  };
  readonly expectedCommitments: {
    insertCommitmentInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly binId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: QualityStatus;
        readonly quantity: number;
        readonly putawayRuleId: string | null;
        readonly sourceReference: string;
        readonly createdByUserId: string;
      },
    ): Promise<ExpectedCommitmentRecord>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      commitmentId: string,
    ): Promise<ExpectedCommitmentRecord | null>;
    listActiveByBinInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<readonly ExpectedCommitmentRecord[]>;
    updateCommitmentStatusInTx(
      transaction: unknown,
      warehouseId: string,
      commitmentId: string,
      status: ExpectedCommitmentStatus,
      isUnplaced?: boolean,
    ): Promise<ExpectedCommitmentRecord | null>;
    redirectCommitmentBinInTx(
      transaction: unknown,
      warehouseId: string,
      commitmentId: string,
      patch: {
        readonly binId: string;
        readonly putawayRuleId: string | null;
        readonly isUnplaced: boolean;
      },
    ): Promise<ExpectedCommitmentRecord | null>;
  };
  readonly reservationRelocation: ReservationRelocationPort;
  readonly stagedPutawayGuard?: StagedPutawayGuardPort;
  readonly queries?: {
    listStockQuants(
      warehouseId: string,
      filters: Readonly<Record<string, unknown>>,
    ): Promise<unknown>;
    listStockLedgerEntries(
      warehouseId: string,
      filters: Readonly<Record<string, unknown>>,
    ): Promise<unknown>;
    listPutawayRules(
      warehouseId: string,
      filters: Readonly<Record<string, unknown>>,
    ): Promise<unknown>;
  };
}
