import type { settleAuditDiscrepancyInTx } from "@/modules/inventory";
import type { BinFreezeHoldDto } from "@/modules/topology";
import type { OperationalRole } from "@/modules/warehouses";
import type {
  CycleCountCampaignBinRecord,
  CycleCountCampaignRecord,
  DiscrepancyAdjustmentLineRecord,
  DiscrepancyAdjustmentRecord,
  NewCycleCountCampaignBinRecord,
  NewCycleCountCampaignRecord,
  NewDiscrepancyAdjustmentLineRecord,
  NewDiscrepancyAdjustmentRecord,
  NewUnmatchedFindingRecord,
  UnmatchedFindingRecord,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { AppError, Result } from "@/shared/errors";
import type {
  AuditFreezeReleaseReasonCode,
  AuditQualityStatus,
  AuditTaskReclaimReasonCode,
  BlindRecountSourceOrigin,
  CycleCountSelectionMode,
  ManualFreezeReasonCode,
  RejectionReasonCode,
  SelfApprovalBadge,
  SelfApprovalReasonCode,
} from "../domain";

export interface AuditCursorPage<T> {
  readonly items: readonly T[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
}

export interface ActiveAuditMembership {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: OperationalRole;
  readonly isSandbox: boolean;
  readonly timezone: string;
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
}

export interface CampaignTargetBin {
  readonly id: string;
  readonly canonicalAddress: string;
  readonly zoneType: string;
  readonly isActive: boolean;
}

export interface LockedBinSnapshot {
  readonly id: string;
  readonly canonicalAddress: string;
  readonly zoneType: string;
  readonly isActive: boolean;
  readonly isFrozen: boolean;
  readonly storageMode: string;
  readonly maxWeightKg: string | null;
}

export interface LockedBlindRecountTask {
  readonly id: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly status: string;
  readonly sourceOrigin: BlindRecountSourceOrigin | string | null;
  readonly attemptNumber: number;
  readonly assignedUserId: string | null;
  readonly claimToken: string | null;
  readonly priorAuditorUserId: string | null;
}

export interface AuditPorts {
  withTransaction<T>(callback: (transaction: DatabaseTransaction) => Promise<T>): Promise<T>;
  generateId(): string;
  now(): Date;
  consumeWriteRateLimit(
    warehouseId: string,
    userId: string,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;

  readonly warehouses: {
    requireActiveMembership(
      warehouseId: string,
      callerUserId: string,
    ): Promise<Result<ActiveAuditMembership, AppError>>;
    lockWarehouseInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
    ): Promise<{ readonly id: string; readonly isSandbox: boolean } | null>;
    countOtherActiveRoleHoldersInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      excludedUserId: string,
      targetRole: OperationalRole,
    ): Promise<number>;
  };

  readonly topology: {
    resolveStorageBinsForCampaignInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly selectionMode: CycleCountSelectionMode;
        readonly binIds: readonly string[];
        readonly targetZoneId?: string | null;
        readonly targetAisleFrom?: string | null;
        readonly targetAisleTo?: string | null;
      },
    ): Promise<{
      readonly bins: readonly CampaignTargetBin[];
      readonly skippedInactiveBinsCount: number;
    }>;
    lockBinInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      binId: string,
    ): Promise<LockedBinSnapshot | null>;
    acquireFreezeHoldInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly binId: string;
        readonly holdOrigin: "cycle_count";
        readonly reasonCode: "inventory_discrepancy_cycle_count";
        readonly placedByUserId: string;
        readonly note?: string | null;
      },
    ): Promise<{ readonly created: boolean; readonly holdId: string }>;
    releaseFreezeHoldsByOriginInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly binId: string;
        readonly origins: readonly ("cycle_count" | "short_pick" | "manual")[];
        readonly releasedByUserId: string;
        readonly releaseReasonCode: AuditFreezeReleaseReasonCode;
        readonly releaseNote?: string | null;
      },
    ): Promise<{ readonly releasedCount: number }>;
    listBinFreezeHolds(
      callerUserId: string,
      warehouseId: string,
      binId: string,
    ): Promise<readonly BinFreezeHoldDto[]>;
    layerManualFreezeHold(input: {
      readonly warehouseId: string;
      readonly binId: string;
      readonly callerUserId: string;
      readonly reasonCode: ManualFreezeReasonCode;
      readonly note?: string | null;
    }): Promise<Result<{ readonly holdId: string }, AppError>>;
    releaseManualFreezeHold(input: {
      readonly warehouseId: string;
      readonly binId: string;
      readonly holdId?: string;
      readonly callerUserId: string;
      readonly mode: "manual_only" | "full_unblock";
      readonly releaseReasonCode: AuditFreezeReleaseReasonCode;
      readonly releaseNote?: string | null;
    }): Promise<Result<{ readonly releasedCount: number }, AppError>>;
  };

  readonly tasks: {
    createBlindRecountTaskInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly binId: string;
        readonly sourceOrigin: BlindRecountSourceOrigin;
        readonly attemptNumber: number;
        readonly priorAuditorUserId?: string | null;
        readonly createdByUserId?: string | null;
      },
    ): Promise<{ readonly id: string; readonly status: string }>;
    findActiveBlindRecountForBinInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      binId: string,
    ): Promise<LockedBlindRecountTask | null>;
    lockBlindRecountTaskInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      taskId: string,
    ): Promise<LockedBlindRecountTask | null>;
    claimBlindRecountTaskInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly taskId: string;
        readonly userId: string;
      },
    ): Promise<
      | {
          readonly ok: true;
          readonly taskId: string;
          readonly claimToken: string;
          readonly attemptNumber: number;
        }
      | { readonly ok: false; readonly reason: string }
    >;
    completeBlindRecountTaskInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly taskId: string;
        readonly userId: string;
        readonly claimToken: string;
      },
    ): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }>;
    cancelOpenCampaignBlindRecountTaskInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly taskId: string;
        readonly cancelledByUserId: string;
      },
    ): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }>;
    reclaimBlindRecountTaskInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly taskId: string;
        readonly reclaimedByUserId: string;
        readonly reasonCode: AuditTaskReclaimReasonCode;
        readonly reasonExplanation?: string | null;
      },
    ): Promise<
      | { readonly ok: true; readonly newClaimToken: string }
      | { readonly ok: false; readonly reason: string }
    >;
    listBlindRecountQueue(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly status?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    }): Promise<AuditCursorPage<Record<string, unknown>>>;
  };

  readonly inventory: {
    listBinOnHandBaselineInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      binId: string,
    ): Promise<
      readonly {
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: AuditQualityStatus;
        readonly onHandQuantity: number;
      }[]
    >;
    listActiveStorageBinIdsForSkusInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      skuIds: readonly string[],
    ): Promise<readonly string[]>;
    inspectBinsAllocatedExpectedInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      binIds: readonly string[],
    ): Promise<
      ReadonlyMap<string, { readonly hasAllocated: boolean; readonly hasExpected: boolean }>
    >;
    evaluateAuditAdvisoryWarningsInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      binId: string,
      countedQuantities: readonly { readonly skuId: string; readonly quantity: number }[],
    ): Promise<{ readonly staticBinWarning: boolean; readonly weightLimitWarning: boolean }>;
    settleAuditDiscrepancyInTx(
      transaction: DatabaseTransaction,
      command: Parameters<typeof settleAuditDiscrepancyInTx>[1],
    ): Promise<Result<{ readonly ledgerEntryIds: readonly string[] }, AppError>>;
  };

  readonly catalog: {
    resolveCountLineInputInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly skuId: string;
        readonly skuPackagingId?: string | null;
      },
    ): Promise<{
      readonly skuId: string;
      readonly trackBatches: boolean;
      readonly packagingMultiplier: number;
    } | null>;
    validateRelinkTargetInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly skuId: string;
        readonly batchId: string | null;
      },
    ): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }>;
    inspectBatchSafetyInTx?(
      transaction: DatabaseTransaction,
      warehouseId: string,
      batchIds: readonly string[],
    ): Promise<
      ReadonlyMap<string, { readonly hasBatchHold: boolean; readonly expiryDate: string | null }>
    >;
  };

  readonly campaigns: {
    insertCampaignInTx(
      transaction: DatabaseTransaction,
      record: NewCycleCountCampaignRecord,
    ): Promise<CycleCountCampaignRecord>;
    insertCampaignBinsInTx(
      transaction: DatabaseTransaction,
      records: readonly NewCycleCountCampaignBinRecord[],
    ): Promise<CycleCountCampaignBinRecord[]>;
    lockCampaignInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      campaignId: string,
    ): Promise<CycleCountCampaignRecord | null>;
    lockCampaignBinInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      campaignId: string,
      campaignBinId: string,
    ): Promise<CycleCountCampaignBinRecord | null>;
    listActiveCampaignLinksForBinsInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      binIds: readonly string[],
    ): Promise<CycleCountCampaignBinRecord[]>;
    listActiveCampaignLinksForTaskInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      warehouseTaskId: string,
    ): Promise<CycleCountCampaignBinRecord[]>;
    listActiveCampaignLinksForAdjustmentInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      adjustmentId: string,
    ): Promise<CycleCountCampaignBinRecord[]>;
    attachTaskLinksToAdjustmentInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      warehouseTaskId: string,
      adjustmentId: string,
      now: Date,
    ): Promise<void>;
    advanceAdjustmentLinksToNextRecountInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      adjustmentId: string,
      nextRecountTaskId: string,
      now: Date,
    ): Promise<void>;
    markCampaignBinCompletedInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      campaignBinId: string,
      now: Date,
    ): Promise<void>;
    markCampaignBinCancelledOrDetachedInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      campaignBinId: string,
      status: "cancelled" | "detached",
      cancelledByUserId: string,
      now: Date,
    ): Promise<void>;
    countOtherActiveLinksForTaskInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      warehouseTaskId: string,
      excludedCampaignBinId: string,
    ): Promise<number>;
    recomputeCampaignProgressInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      campaignId: string,
      now: Date,
    ): Promise<CycleCountCampaignRecord | null>;
  };

  readonly adjustments: {
    insertAdjustmentInTx(
      transaction: DatabaseTransaction,
      record: NewDiscrepancyAdjustmentRecord,
    ): Promise<DiscrepancyAdjustmentRecord>;
    insertLinesInTx(
      transaction: DatabaseTransaction,
      records: readonly NewDiscrepancyAdjustmentLineRecord[],
    ): Promise<DiscrepancyAdjustmentLineRecord[]>;
    insertUnmatchedFindingsInTx(
      transaction: DatabaseTransaction,
      records: readonly NewUnmatchedFindingRecord[],
    ): Promise<UnmatchedFindingRecord[]>;
    lockAdjustmentInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      adjustmentId: string,
    ): Promise<DiscrepancyAdjustmentRecord | null>;
    findPendingAdjustmentForBinInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      binId: string,
    ): Promise<DiscrepancyAdjustmentRecord | null>;
    listLinesInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      adjustmentId: string,
    ): Promise<DiscrepancyAdjustmentLineRecord[]>;
    listFindingsInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      adjustmentId: string,
    ): Promise<UnmatchedFindingRecord[]>;
    lockUnmatchedFindingInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      adjustmentId: string,
      findingId: string,
    ): Promise<UnmatchedFindingRecord | null>;
    relinkUnmatchedFindingInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly findingId: string;
        readonly linkedSkuId: string;
        readonly linkedBatchId: string | null;
        readonly relinkedByUserId: string;
        readonly now: Date;
      },
    ): Promise<UnmatchedFindingRecord | null>;
    approvePendingAdjustmentInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly adjustmentId: string;
        readonly resolvedByUserId: string;
        readonly defaultQuarantineBinId: string | null;
        readonly selfApprovalBadge: SelfApprovalBadge | null;
        readonly selfApprovalReasonCode: SelfApprovalReasonCode | null;
        readonly selfApprovalExplanation: string | null;
        readonly now: Date;
      },
    ): Promise<DiscrepancyAdjustmentRecord | null>;
    rejectPendingAdjustmentInTx(
      transaction: DatabaseTransaction,
      input: {
        readonly warehouseId: string;
        readonly adjustmentId: string;
        readonly resolvedByUserId: string;
        readonly rejectionReasonCode: RejectionReasonCode;
        readonly rejectionReasonExplanation: string | null;
        readonly nextRecountTaskId: string;
        readonly now: Date;
      },
    ): Promise<DiscrepancyAdjustmentRecord | null>;
  };

  readonly balanceViewLogs: {
    upsertLastViewedAt(warehouseId: string, userId: string, viewedAt?: Date): Promise<void>;
    findLastViewedAtInTx(
      transaction: DatabaseTransaction,
      warehouseId: string,
      userId: string,
    ): Promise<Date | null>;
  };

  readonly queries: {
    listCampaigns(input: {
      readonly warehouseId: string;
      readonly activeRole: OperationalRole;
      readonly status?: string | null;
      readonly skuId?: string | null;
      readonly search?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    }): Promise<AuditCursorPage<unknown>>;
    getCampaignDetail(input: {
      readonly warehouseId: string;
      readonly campaignId: string;
      readonly activeRole: OperationalRole;
    }): Promise<{
      readonly campaign: unknown;
      readonly bins: readonly unknown[];
    } | null>;
    listAdjustments(input: {
      readonly warehouseId: string;
      readonly activeRole: OperationalRole;
      readonly status?: string | null;
      readonly binId?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    }): Promise<AuditCursorPage<unknown>>;
    getAdjustmentDetail(input: {
      readonly warehouseId: string;
      readonly adjustmentId: string;
      readonly activeRole: OperationalRole;
    }): Promise<unknown>;
    listActiveQuarantineBinOptions(warehouseId: string): Promise<
      readonly {
        readonly id: string;
        readonly canonicalAddress: string;
        readonly zoneId: string;
      }[]
    >;
    getBlindRecountAssignedBin(
      warehouseId: string,
      taskId: string,
    ): Promise<{ readonly binId: string; readonly canonicalAddress: string } | null>;
    listSimulateScanCatalog(
      warehouseId: string,
      options?: {
        readonly search?: string | null;
        readonly after?: string | null;
        readonly limit?: number;
      },
    ): Promise<
      AuditCursorPage<{
        readonly id: string;
        readonly skuCode: string;
        readonly name: string;
        readonly baseUom: string;
        readonly barcode: string | null;
        readonly trackBatches: boolean;
        readonly requiresExpiry: boolean;
        readonly packagings: readonly {
          readonly id: string;
          readonly name: string;
          readonly baseUomMultiplier: number;
        }[];
      }>
    >;
  };
}
