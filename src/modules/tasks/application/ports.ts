import type { AppError, Result } from "@/shared/errors";
import type {
  PutawayOverrideReasonCode,
  PutawayReclaimReasonCode,
  WarehouseTaskOrigin,
  WarehouseTaskStatus,
  WarehouseTaskType,
} from "../domain";

export interface WarehouseTaskDirectoryItem {
  readonly id: string;
  readonly warehouseId: string;
  readonly taskType: WarehouseTaskType;
  readonly status: WarehouseTaskStatus;
  readonly needsTargetBin: boolean;
  readonly sourceOrigin: string;
  readonly outboundOrderId?: string | null;
  readonly outboundOrderNumber?: string | null;
  readonly isVip?: boolean;
  readonly sourceBinId: string;
  readonly sourceBinAddress: string;
  readonly targetBinId: string | null;
  readonly targetBinAddress: string | null;
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly batchId: string | null;
  readonly batchNumber: string | null;
  readonly quantity: number;
  readonly assignedToUserId: string | null;
  readonly assignedToDisplayName: string | null;
  readonly pickedUpAt: Date | null;
  readonly createdAt: Date;
}

export interface WarehouseTaskSnapshot {
  readonly id: string;
  readonly warehouseId: string;
  readonly taskType: WarehouseTaskType;
  readonly status: WarehouseTaskStatus;
  readonly needsTargetBin: boolean;
  readonly sourceOrigin: WarehouseTaskOrigin;
  readonly sourceReceiptBatchId: string | null;
  readonly sourceDispositionId: string | null;
  readonly outboundOrderId?: string | null;
  readonly isVip?: boolean;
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
    scope?: "inbound_tasks_write" | "outbound_write",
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
    hasNonEmptyVirtualCartInTx?(
      transaction: unknown,
      warehouseId: string,
      userId: string,
    ): Promise<boolean>;
    transferBetweenVirtualCartsInTx?(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly fromCartUserId: string;
        readonly toCartUserId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly reasonCode: "outbound_cart_handoff" | "outbound_pick_reclaim" | "other";
        readonly reasonExplanation?: string | null;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<unknown, AppError>>;
    transferAllocatedToCartInTx?(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly sourceBinId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly operationReference?: string | null;
        readonly allowedSourceZoneTypes?: readonly ("storage" | "packing" | "expedition")[];
      },
    ): Promise<Result<unknown, AppError>>;
    transferCartToStagingBinInTx?(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly destinationBinId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<unknown, AppError>>;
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
    promoteNextBoundPendingPutbackInTx?(
      transaction: unknown,
      warehouseId: string,
      workerUserId: string,
      now: Date,
    ): Promise<WarehouseTaskSnapshot | null>;
  };
  readonly outboundLifecycle?: OutboundTaskLifecyclePort;
}

export interface OutboundReclaimLifecycleResult {
  readonly order?: unknown;
  readonly spawnedPutbackTasks?: readonly unknown[];
}

export interface OutboundTaskLifecyclePort {
  onPickTaskClaimedInTx(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
    pickerUserId: string,
  ): Promise<Result<void, AppError>>;
  onPickTaskReclaimedEmptyInTx(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
  ): Promise<Result<OutboundReclaimLifecycleResult | undefined, AppError>>;
  onPickTaskReclaimedWithCartInTx(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
    input: {
      readonly mode: "cart_recovery" | "post_pick_cancel";
      readonly actorUserId: string;
      readonly previousPickerUserId: string;
      readonly reasonCode: string;
      readonly reasonExplanation: string | null;
    },
  ): Promise<Result<OutboundReclaimLifecycleResult | undefined, AppError>>;
  onPutbackCompletedInTx(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
    skuId: string,
    batchId: string | null,
    originLocationType: "bin" | "cart_user",
    originLocationId: string,
  ): Promise<Result<void, AppError>>;
  onCartPutbackReassignedInTx?(
    transaction: unknown,
    warehouseId: string,
    outboundOrderId: string,
    skuId: string,
    batchId: string | null,
    fromWorkerUserId: string,
    toWorkerUserId: string,
  ): Promise<Result<void, AppError>>;
}
