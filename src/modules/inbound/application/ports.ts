import type { AppError, Result } from "@/shared/errors";
import type {
  AsnStatus,
  AutoQuarantinedReason,
  ClosureReasonCode,
  DiscrepancyReasonCode,
  QuarantineDispositionAction,
  QuarantineDispositionReasonCode,
  ReceiptExceptionReasonCode,
  ReceivingQualityStatus,
} from "../domain";

export interface InboundMemberContext {
  readonly warehouseId: string;
  readonly activeRole: string;
  readonly timezone: string;
}

export interface InboundAsnRecord {
  readonly id: string;
  readonly warehouseId: string;
  readonly asnNumber: string;
  readonly partnerId: string;
  readonly status: AsnStatus;
  readonly expectedArrivalDate: string | null;
  readonly notes: string | null;
  readonly discrepancyReasonCode: DiscrepancyReasonCode | null;
  readonly discrepancyReasonExplanation: string | null;
  readonly closureReasonCode: ClosureReasonCode | null;
  readonly closureReasonExplanation: string | null;
}

export interface InboundAsnLineRecord {
  readonly id: string;
  readonly warehouseId: string;
  readonly asnId: string;
  readonly skuId: string;
  readonly skuPackagingId: string | null;
  readonly expectedQuantity: number;
}

export interface InboundReceiptBatchRecord {
  readonly id: string;
  readonly warehouseId: string;
  readonly asnId: string;
  readonly asnLineId: string;
  readonly idempotencyKey: string;
  readonly skuId: string;
  readonly skuPackagingId: string | null;
  readonly batchId: string | null;
  readonly qualityStatus: ReceivingQualityStatus;
  readonly autoQuarantinedReason: AutoQuarantinedReason | null;
  readonly targetBinId: string;
  readonly quantity: number;
  readonly reasonCode: ReceiptExceptionReasonCode | null;
  readonly reasonExplanation: string | null;
  readonly receivedByUserId: string;
}

export interface InboundQuarantineDispositionRecord {
  readonly id: string;
  readonly warehouseId: string;
  readonly quarantineBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly sourceQualityStatus: "defect" | "quarantine";
  readonly action: QuarantineDispositionAction;
  readonly quantity: number;
  readonly reasonCode: QuarantineDispositionReasonCode;
  readonly reasonExplanation: string | null;
  readonly actorUserId: string;
}

export interface InboundTaskCreationPort {
  createPutawayTaskInTx(
    transaction: unknown,
    input: {
      readonly warehouseId: string;
      readonly actorUserId: string;
      readonly sourceOrigin: "inbound_receipt" | "quarantine_release";
      readonly sourceReceiptBatchId: string | null;
      readonly sourceDispositionId: string | null;
      readonly sourceBinId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly quantity: number;
    },
  ): Promise<{
    readonly taskId: string;
    readonly targetBinId?: string | null;
    readonly needsTargetBin: boolean;
  }>;
  findSpawnedTaskByReceiptBatchInTx?(
    transaction: unknown,
    warehouseId: string,
    receiptBatchId: string,
  ): Promise<{ readonly taskId: string; readonly needsTargetBin: boolean } | null>;
}

export const noopInboundTaskCreationPort: InboundTaskCreationPort = {
  async createPutawayTaskInTx() {
    return { taskId: "noop-task", targetBinId: null, needsTargetBin: true };
  },
};

export interface InboundAppPorts {
  generateId(): string;
  now(): Date;
  runInTransaction<TResult>(work: (transaction: unknown) => Promise<TResult>): Promise<TResult>;
  requireWarehouseMember(
    userId: string,
    warehouseId: string,
  ): Promise<Result<InboundMemberContext, AppError>>;
  lockWarehouseForUpdate(
    transaction: unknown,
    warehouseId: string,
  ): Promise<{ readonly id: string; readonly timezone: string } | null>;
  consumeWriteRateLimit(
    warehouseId: string,
    userId: string,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  readonly catalog: {
    findActiveSupplierPartnerInTx(
      transaction: unknown,
      warehouseId: string,
      partnerId: string,
    ): Promise<{
      readonly id: string;
      readonly isActive: boolean;
      readonly roleType: string;
    } | null>;
    findSkuInTx(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
    ): Promise<{
      readonly id: string;
      readonly isActive: boolean;
      readonly trackBatches: boolean;
      readonly requiresExpiry: boolean;
    } | null>;
    findPackagingInTx(
      transaction: unknown,
      warehouseId: string,
      packagingId: string,
    ): Promise<{
      readonly id: string;
      readonly skuId: string;
      readonly isActive: boolean;
      readonly baseUomMultiplier: number;
    } | null>;
    findBatchByCodeInTx(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
      batchNumber: string,
    ): Promise<{
      readonly id: string;
      readonly expiryDate: string | null;
      readonly isHeld: boolean;
    } | null>;
    ensureOrCreateBatchInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly skuId: string;
        readonly batchNumber: string;
        readonly expiryDate: string | null;
      },
    ): Promise<
      Result<
        { readonly id: string; readonly expiryDate: string | null; readonly isHeld: boolean },
        AppError
      >
    >;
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
  };
  readonly inventory: {
    postReceiptInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: ReceivingQualityStatus;
        readonly quantity: number;
        readonly toBinId: string;
        readonly operationReference: string;
      },
    ): Promise<Result<unknown, AppError>>;
    convertQualityStatusInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly binId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly sourceQualityStatus: "defect" | "quarantine";
        readonly quantity: number;
        readonly reasonCode: "quarantine_release_to_good" | "other";
        readonly reasonExplanation: string | null;
        readonly operationReference: string;
      },
    ): Promise<Result<unknown, AppError>>;
    returnToSupplierInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly binId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly sourceQualityStatus: "defect" | "quarantine";
        readonly quantity: number;
        readonly reasonCode: "quarantine_return_to_supplier" | "other";
        readonly reasonExplanation: string | null;
        readonly operationReference: string;
      },
    ): Promise<Result<unknown, AppError>>;
    writeOffToLostAndFoundInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly binId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly sourceQualityStatus: "defect" | "quarantine";
        readonly quantity: number;
        readonly reasonCode: "quarantine_scrap" | "other";
        readonly reasonExplanation: string | null;
        readonly operationReference: string;
      },
    ): Promise<Result<unknown, AppError>>;
  };
  readonly asns: {
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      asnId: string,
    ): Promise<InboundAsnRecord | null>;
    listLinesByAsnInTx(
      transaction: unknown,
      warehouseId: string,
      asnId: string,
    ): Promise<readonly InboundAsnLineRecord[]>;
    insertAsnWithLinesInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly asnNumber: string;
        readonly partnerId: string;
        readonly expectedArrivalDate: string | null;
        readonly notes: string | null;
        readonly createdByUserId: string;
        readonly lines: readonly {
          readonly id: string;
          readonly skuId: string;
          readonly skuPackagingId: string | null;
          readonly expectedQuantity: number;
        }[];
      },
    ): Promise<{ readonly asn: InboundAsnRecord; readonly lines: readonly InboundAsnLineRecord[] }>;
    updateDraftAsnInTx(
      transaction: unknown,
      warehouseId: string,
      asnId: string,
      input: {
        readonly asnNumber: string;
        readonly partnerId: string;
        readonly expectedArrivalDate: string | null;
        readonly notes: string | null;
        readonly lines: readonly {
          readonly id: string;
          readonly skuId: string;
          readonly skuPackagingId: string | null;
          readonly expectedQuantity: number;
        }[];
      },
    ): Promise<{
      readonly asn: InboundAsnRecord;
      readonly lines: readonly InboundAsnLineRecord[];
    } | null>;
    deleteDraftAsnInTx(transaction: unknown, warehouseId: string, asnId: string): Promise<boolean>;
    updateAsnStatusInTx(
      transaction: unknown,
      warehouseId: string,
      asnId: string,
      patch: {
        readonly status: AsnStatus;
        readonly discrepancyReasonCode?: DiscrepancyReasonCode | null;
        readonly discrepancyReasonExplanation?: string | null;
        readonly closureReasonCode?: ClosureReasonCode | null;
        readonly closureReasonExplanation?: string | null;
        readonly releasedByUserId?: string | null;
        readonly releasedAt?: Date | null;
        readonly receivingStartedAt?: Date | null;
        readonly receivingFinishedAt?: Date | null;
        readonly closedByUserId?: string | null;
        readonly closedAt?: Date | null;
        readonly cancelledByUserId?: string | null;
        readonly cancelledAt?: Date | null;
      },
    ): Promise<InboundAsnRecord | null>;
  };
  readonly receiptBatches: {
    findByIdempotencyKeyInTx(
      transaction: unknown,
      warehouseId: string,
      idempotencyKey: string,
    ): Promise<InboundReceiptBatchRecord | null>;
    listByAsnInTx(
      transaction: unknown,
      warehouseId: string,
      asnId: string,
    ): Promise<readonly InboundReceiptBatchRecord[]>;
    insertReceiptBatchInTx(
      transaction: unknown,
      input: Omit<InboundReceiptBatchRecord, "createdAt">,
    ): Promise<InboundReceiptBatchRecord>;
  };
  readonly quarantineDispositions: {
    insertDispositionInTx(
      transaction: unknown,
      input: Omit<InboundQuarantineDispositionRecord, "createdAt">,
    ): Promise<InboundQuarantineDispositionRecord>;
  };
  readonly taskCreation: InboundTaskCreationPort;
}
