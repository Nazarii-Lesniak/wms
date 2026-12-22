import type { AppError, Result } from "@/shared/errors";
import type {
  OutboundAllocationStage,
  OutboundHoldKind,
  OutboundHoldResolutionAction,
  OutboundOrderStatus,
} from "../domain";
import type {
  OutboundCursorPage,
  OutboundDiscrepancyEntity,
  OutboundOrderAllocationEntity,
  OutboundOrderDetailDto,
  OutboundOrderDirectoryItem,
  OutboundOrderEntity,
  OutboundOrderLineEntity,
  OutboundShippingParcelEntity,
  OutboundShippingParcelItemEntity,
} from "./types";

export interface OutboundWarehouseMemberContext {
  readonly warehouseId: string;
  readonly activeRole: string;
  readonly isSandbox: boolean;
  readonly timezone: string;
}

export interface OutboundAppPorts {
  generateId(): string;
  now(): Date;
  runInTransaction<TResult>(work: (transaction: unknown) => Promise<TResult>): Promise<TResult>;
  requireWarehouseMember(
    userId: string,
    warehouseId: string,
  ): Promise<Result<OutboundWarehouseMemberContext, AppError>>;
  lockWarehouseForUpdate(
    transaction: unknown,
    warehouseId: string,
  ): Promise<{
    readonly id: string;
    readonly timezone: string;
    readonly isSandbox: boolean;
  } | null>;
  consumeWriteRateLimit(
    warehouseId: string,
    userId: string,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  readonly catalog: {
    findPartnerByIdInTx(
      transaction: unknown,
      warehouseId: string,
      partnerId: string,
    ): Promise<{
      readonly id: string;
      readonly name: string;
      readonly partnerKind: "supplier" | "customer" | "both";
      readonly isActive: boolean;
    } | null>;
    findSkuByIdInTx(
      transaction: unknown,
      warehouseId: string,
      skuId: string,
    ): Promise<{
      readonly id: string;
      readonly skuCode: string;
      readonly name: string;
      readonly baseUom: string;
      readonly trackBatches: boolean;
      readonly requiresExpiry: boolean;
      readonly isActive: boolean;
    } | null>;
    findPackagingByIdInTx(
      transaction: unknown,
      warehouseId: string,
      packagingId: string,
    ): Promise<{
      readonly id: string;
      readonly skuId: string;
      readonly baseUomMultiplier: number;
      readonly isActive: boolean;
    } | null>;
    findBatchByIdInTx(
      transaction: unknown,
      warehouseId: string,
      batchId: string,
    ): Promise<{
      readonly id: string;
      readonly skuId: string;
      readonly batchNumber: string;
      readonly expiryDate: string | null;
      readonly isHeld: boolean;
    } | null>;
  };
  readonly topology: {
    findBinByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<{
      readonly id: string;
      readonly zoneType: string;
      readonly canonicalAddress: string;
      readonly isActive: boolean;
      readonly isFrozen: boolean;
    } | null>;
    listActiveBinsByZoneTypeInTx(
      transaction: unknown,
      warehouseId: string,
      zoneType: "packing" | "expedition" | "quarantine",
    ): Promise<
      readonly {
        readonly id: string;
        readonly canonicalAddress: string;
        readonly isActive: boolean;
        readonly isFrozen: boolean;
      }[]
    >;
    applyAutomaticShortPickFreezeInTx?(
      transaction: unknown,
      warehouseId: string,
      binId: string,
      actorUserId: string,
    ): Promise<Result<unknown, AppError> | undefined>;
  };
  readonly inventory: {
    allocateStockFefoFifoInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly skuId: string;
        readonly requestedQuantity: number;
        readonly mode: "all_or_nothing" | "partial";
      },
    ): Promise<
      Result<
        {
          readonly slices: readonly {
            readonly binId: string;
            readonly skuId: string;
            readonly batchId: string | null;
            readonly allocatedQuantity: number;
          }[];
        },
        AppError
      >
    >;
    releaseStockAllocationInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly binId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
      },
    ): Promise<Result<{ readonly releasedQuantity: number }, AppError>>;
    suggestAndCommitPutawayInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: "good";
        readonly quantity: number;
        readonly sourceReference: string;
      },
    ): Promise<
      Result<
        {
          readonly targetBinId: string | null;
          readonly targetBinAddress: string | null;
          readonly expectedCommitmentId: string | null;
          readonly needsTargetBin: boolean;
        },
        AppError
      >
    >;
    transferAllocatedToCartInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly sourceBinId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<{ readonly ledgerEntryId: string }, AppError>>;
    transferCartToStagingBinInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly cartUserId: string;
        readonly destinationBinId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<{ readonly ledgerEntryId: string }, AppError>>;
    transferStagingBinToStagingBinInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly sourceBinId: string;
        readonly destinationBinId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<{ readonly ledgerEntryId: string }, AppError>>;
    dispatchFromExpeditionBinInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly expeditionBinId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<{ readonly ledgerEntryId: string }, AppError>>;
    writeOffAllocatedShortageInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly binId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
        readonly reasonCode: "outbound_shortage_write_off" | "other";
        readonly reasonExplanation: string | null;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<{ readonly ledgerEntryId: string }, AppError>>;
    moveAllocatedToQuarantineInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly actorUserId: string;
        readonly sourceLocationType: "bin" | "cart_user";
        readonly sourceLocationId: string;
        readonly quarantineBinId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly qualityStatus: "defect" | "quarantine";
        readonly quantity: number;
        readonly reasonCode: "outbound_damaged_quarantine" | "outbound_hold_quarantine" | "other";
        readonly reasonExplanation: string | null;
        readonly operationReference?: string | null;
      },
    ): Promise<Result<{ readonly ledgerEntryId: string }, AppError>>;
  };
  readonly orders: {
    insertOrderWithLinesInTx(
      transaction: unknown,
      input: {
        readonly order: {
          readonly id: string;
          readonly warehouseId: string;
          readonly orderNumber: string;
          readonly partnerId: string;
          readonly isVip: boolean;
          readonly notes: string | null;
          readonly createdByUserId: string;
        };
        readonly lines: readonly {
          readonly id: string;
          readonly skuId: string;
          readonly skuPackagingId: string | null;
          readonly requestedQuantity: number;
        }[];
      },
    ): Promise<{
      readonly order: OutboundOrderEntity;
      readonly lines: readonly OutboundOrderLineEntity[];
    }>;
    findByIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
    ): Promise<OutboundOrderEntity | null>;
    listLinesByOrderInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
    ): Promise<readonly OutboundOrderLineEntity[]>;
    replaceOrderLinesInTx(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
      patch: { readonly partnerId: string; readonly isVip: boolean; readonly notes: string | null },
      lines: readonly {
        readonly id: string;
        readonly skuId: string;
        readonly skuPackagingId: string | null;
        readonly requestedQuantity: number;
      }[],
    ): Promise<{
      readonly order: OutboundOrderEntity;
      readonly lines: readonly OutboundOrderLineEntity[];
    }>;
    deleteNewOrderInTx(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
    ): Promise<boolean>;
    updateOrderInTx(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
      patch: Partial<{
        readonly status: OutboundOrderStatus;
        readonly isVip: boolean;
        readonly isShortShipped: boolean;
        readonly holdKind: OutboundHoldKind | null;
        readonly holdReasonCode: string | null;
        readonly holdReasonExplanation: string | null;
        readonly holdSetByUserId: string | null;
        readonly holdSetAt: Date | null;
        readonly holdResolutionAction: OutboundHoldResolutionAction | null;
        readonly holdResolutionReasonCode: string | null;
        readonly holdResolutionExplanation: string | null;
        readonly holdResolvedByUserId: string | null;
        readonly holdResolvedAt: Date | null;
        readonly shortShipReasonCode: string | null;
        readonly shortShipReasonExplanation: string | null;
        readonly cancelReasonCode: string | null;
        readonly cancelReasonExplanation: string | null;
        readonly allocatedByUserId: string | null;
        readonly allocatedAt: Date | null;
        readonly pickingStartedAt: Date | null;
        readonly pickedAt: Date | null;
        readonly checkedByUserId: string | null;
        readonly checkedAt: Date | null;
        readonly packedByUserId: string | null;
        readonly packedAt: Date | null;
        readonly shippedByUserId: string | null;
        readonly shippedAt: Date | null;
        readonly cancelledByUserId: string | null;
        readonly cancelledAt: Date | null;
      }>,
    ): Promise<OutboundOrderEntity | null>;
    transitionPackedToShippedSingleWinnerInTx(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
      actorUserId: string,
      shippedAt: Date,
    ): Promise<OutboundOrderEntity | null>;
  };
  readonly allocations: {
    insertAllocationsBatchInTx(
      transaction: unknown,
      inputs: readonly {
        readonly id: string;
        readonly warehouseId: string;
        readonly outboundOrderId: string;
        readonly outboundOrderLineId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly stage: OutboundAllocationStage;
        readonly locationType: "bin" | "cart_user";
        readonly locationId: string;
        readonly quantity: number;
      }[],
    ): Promise<readonly OutboundOrderAllocationEntity[]>;
    listByOrderInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
      stages?: readonly OutboundAllocationStage[],
    ): Promise<readonly OutboundOrderAllocationEntity[]>;
    updateAllocationInTx(
      transaction: unknown,
      warehouseId: string,
      allocationId: string,
      patch: Partial<{
        readonly stage: OutboundAllocationStage;
        readonly locationType: "bin" | "cart_user";
        readonly locationId: string;
        readonly quantity: number;
      }>,
    ): Promise<OutboundOrderAllocationEntity | null>;
  };
  readonly parcels: {
    insertParcelsBatchInTx(
      transaction: unknown,
      parcels: readonly {
        readonly id: string;
        readonly warehouseId: string;
        readonly outboundOrderId: string;
        readonly parcelSequence: number;
        readonly totalParcels: number;
        readonly parcelBarcode: string;
        readonly expeditionBinId: string;
        readonly packedByUserId: string;
      }[],
      items: readonly {
        readonly id: string;
        readonly warehouseId: string;
        readonly parcelId: string;
        readonly outboundOrderLineId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly quantity: number;
      }[],
    ): Promise<{
      readonly parcels: readonly OutboundShippingParcelEntity[];
      readonly items: readonly OutboundShippingParcelItemEntity[];
    }>;
    listParcelsByOrderInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
    ): Promise<readonly OutboundShippingParcelEntity[]>;
    updateParcelsStatusByOrderInTx(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
      status: "shipped" | "voided",
    ): Promise<number>;
  };
  readonly discrepancies: {
    insertDiscrepancyInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly outboundOrderId: string;
        readonly outboundOrderLineId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        readonly sourcePackingBinId: string;
        readonly discrepancyKind: "shortage" | "damaged";
        readonly quantity: number;
        readonly reasonCode: string;
        readonly reasonExplanation: string | null;
        readonly reportedByUserId: string;
      },
    ): Promise<OutboundDiscrepancyEntity>;
    listOpenByOrderInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
    ): Promise<readonly OutboundDiscrepancyEntity[]>;
    resolveOpenByOrderInTx(
      transaction: unknown,
      warehouseId: string,
      orderId: string,
      patch: {
        readonly resolutionStatus: "resolved_short_ship" | "resolved_cancelled";
        readonly targetQuarantineBinId: string | null;
        readonly resolvedByUserId: string;
        readonly resolvedAt: Date;
        readonly resolutionReasonCode: string;
        readonly resolutionReasonExplanation: string | null;
      },
    ): Promise<number>;
  };
  readonly tasks: {
    insertOutboundTaskInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly taskType: "pick" | "putback";
        readonly status: "open" | "in_progress" | "bound_pending";
        readonly sourceOrigin:
          | "outbound_order"
          | "outbound_cancel_cart"
          | "outbound_cancel_staging";
        readonly outboundOrderId: string;
        readonly isVip: boolean;
        readonly sourceBinId: string | null;
        readonly targetBinId: string | null;
        readonly expectedCommitmentId: string | null;
        readonly needsTargetBin: boolean;
        readonly skuId: string | null;
        readonly batchId: string | null;
        readonly quantity: number | null;
        readonly assignedToUserId: string | null;
        readonly claimedAt: Date | null;
        readonly pickedUpAt: Date | null;
        readonly createdByUserId: string;
      },
    ): Promise<unknown>;
    upsertBlindRecountTaskInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly sourceBinId: string;
        readonly outboundOrderId: string | null;
        readonly createdByUserId: string;
      },
    ): Promise<string>;
    updateVipByOutboundOrderInTx(
      transaction: unknown,
      warehouseId: string,
      outboundOrderId: string,
      isVip: boolean,
    ): Promise<number>;
    cancelOpenPickTasksByOutboundOrderInTx(
      transaction: unknown,
      warehouseId: string,
      outboundOrderId: string,
    ): Promise<number>;
    completePickTasksByOutboundOrderInTx?(
      transaction: unknown,
      warehouseId: string,
      outboundOrderId: string,
      completedAt: Date,
    ): Promise<number>;
    findByOutboundOrderIdInTxForUpdate(
      transaction: unknown,
      warehouseId: string,
      outboundOrderId: string,
      taskTypes?: readonly ("pick" | "putback" | "blind_recount")[],
    ): Promise<
      readonly {
        readonly id: string;
        readonly taskType: string;
        readonly status: string;
        readonly assignedToUserId: string | null;
      }[]
    >;
  };
  readonly queries: {
    listOutboundOrders(
      warehouseId: string,
      filters: {
        readonly status?: OutboundOrderStatus;
        readonly partnerId?: string;
        readonly skuId?: string;
        readonly isVip?: boolean;
        readonly isShortShipped?: boolean;
        readonly hasHold?: boolean;
        readonly holdKind?: OutboundHoldKind;
        readonly assigneeUserId?: string;
        readonly search?: string;
        readonly cursor?: string;
        readonly before?: string;
        readonly limit?: number;
      },
    ): Promise<OutboundCursorPage<OutboundOrderDirectoryItem>>;
    getOutboundOrderDetail(
      warehouseId: string,
      orderId: string,
    ): Promise<OutboundOrderDetailDto | null>;
  };
}
