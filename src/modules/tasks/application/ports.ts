import type { AppError, Result } from "@/shared/errors";
import type {
  PutawayOverrideReasonCode,
  PutawayReclaimReasonCode,
  WarehouseTaskOrigin,
  WarehouseTaskStatus,
  WarehouseTaskType,
} from "../domain";

export interface WarehouseTaskSnapshot {
  readonly id: string;
  readonly warehouseId: string;
  readonly taskType: WarehouseTaskType;
  readonly status: WarehouseTaskStatus;
  readonly needsTargetBin: boolean;
  readonly sourceOrigin: WarehouseTaskOrigin;
  readonly sourceReceiptBatchId: string | null;
  readonly sourceDispositionId: string | null;
  readonly sourceBinId: string;
  readonly targetBinId: string | null;
  readonly expectedCommitmentId: string | null;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "good";
  readonly quantity: number;
  readonly assignedToUserId: string | null;
  readonly claimedAt: Date | null;
  readonly pickedUpAt: Date | null;
  readonly completedAt: Date | null;
  readonly overrideReasonCode: PutawayOverrideReasonCode | null;
  readonly overrideReasonExplanation: string | null;
  readonly lastReclaimedByUserId: string | null;
  readonly lastReclaimedAt: Date | null;
  readonly lastReclaimReasonCode: PutawayReclaimReasonCode | null;
  readonly lastReclaimReasonExplanation: string | null;
  readonly createdByUserId: string;
}

export interface TasksAppPorts {
  generateId(): string;
  now(): Date;
  runInTransaction<TResult>(work: (transaction: unknown) => Promise<TResult>): Promise<TResult>;
  requireWarehouseMember(
    userId: string,
    warehouseId: string,
  ): Promise<Result<{ readonly warehouseId: string; readonly activeRole: string }, AppError>>;
  lockWarehouseForUpdate(
    transaction: unknown,
    warehouseId: string,
  ): Promise<{ readonly id: string } | null>;
  consumeWriteRateLimit(
    warehouseId: string,
    userId: string,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  readonly inventory: {
    suggestAndCommitPutawayInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: "good";
        readonly quantity: number;
        readonly commitExpected: true;
        readonly sourceReference: string;
      },
    ): Promise<
      Result<
        { readonly targetBinId: string; readonly expectedCommitmentId: string | null },
        AppError
      >
    >;
    releaseExpectedCommitmentInTx(
      transaction: unknown,
      input: { readonly warehouseId: string; readonly commitmentId: string },
    ): Promise<Result<unknown, AppError>>;
    postVirtualLocationTransferInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly movementKind: "pick" | "putback";
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: "good";
        readonly quantity: number;
        readonly fromLocationType: "bin" | "cart_user";
        readonly fromLocationId: string;
        readonly toLocationType: "bin" | "cart_user";
        readonly toLocationId: string;
        readonly expectedCommitmentId?: string | null;
        readonly operationReference: string;
        readonly enforceStorageZone?: boolean;
        readonly reasonCode?: "putaway_reclaim" | "putaway_override" | null;
        readonly reasonExplanation?: string | null;
      },
    ): Promise<Result<unknown, AppError>>;
    createExpectedCommitmentForBinInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly binId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly sourceReference: string;
      },
    ): Promise<Result<{ readonly commitmentId: string }, AppError>>;
  };
  readonly topology: {
    findBinByIdInTx(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<{
      readonly id: string;
      readonly canonicalAddress: string;
      readonly zoneType: string;
      readonly isActive: boolean;
      readonly isFrozen: boolean;
    } | null>;
    findFallbackSourceZoneBinInTx(
      transaction: unknown,
      warehouseId: string,
      preferredBinId: string,
    ): Promise<{ readonly id: string; readonly canonicalAddress: string } | null>;
  };
  readonly tasks: {
    insertTaskInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly sourceOrigin: WarehouseTaskOrigin;
        readonly sourceReceiptBatchId: string | null;
        readonly sourceDispositionId: string | null;
        readonly sourceBinId: string;
        readonly targetBinId: string | null;
        readonly expectedCommitmentId: string | null;
        readonly needsTargetBin: boolean;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly createdByUserId: string;
      },
    ): Promise<WarehouseTaskSnapshot>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      taskId: string,
    ): Promise<WarehouseTaskSnapshot | null>;
    claimOpenTaskSkipLockedInTx(
      transaction: unknown,
      warehouseId: string,
      taskId: string,
    ): Promise<WarehouseTaskSnapshot | null>;
    findActiveTaskForWorkerInTx(
      transaction: unknown,
      warehouseId: string,
      workerUserId: string,
    ): Promise<WarehouseTaskSnapshot | null>;
    updateTaskInTx(
      transaction: unknown,
      warehouseId: string,
      taskId: string,
      patch: Partial<WarehouseTaskSnapshot>,
    ): Promise<WarehouseTaskSnapshot | null>;
  };
}
