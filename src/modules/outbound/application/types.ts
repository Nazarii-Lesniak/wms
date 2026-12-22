import type {
  OutboundAllocationStage,
  OutboundHoldKind,
  OutboundHoldResolutionAction,
  OutboundOrderStatus,
} from "../domain";

export interface OutboundCursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly hasPrev?: boolean;
  readonly nextCursor: string | null;
}

export interface OutboundOrderEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly orderNumber: string;
  readonly partnerId: string;
  readonly status: OutboundOrderStatus;
  readonly isVip: boolean;
  readonly isShortShipped: boolean;
  readonly notes: string | null;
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
  readonly createdByUserId: string;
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
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OutboundOrderLineEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly outboundOrderId: string;
  readonly skuId: string;
  readonly skuPackagingId: string | null;
  readonly requestedQuantity: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OutboundOrderAllocationEntity {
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
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OutboundShippingParcelEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly outboundOrderId: string;
  readonly parcelSequence: number;
  readonly totalParcels: number;
  readonly parcelBarcode: string;
  readonly expeditionBinId: string;
  readonly status: "active" | "shipped" | "voided";
  readonly packedByUserId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OutboundShippingParcelItemEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly parcelId: string;
  readonly outboundOrderLineId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
  readonly createdAt: Date;
}

export interface OutboundDiscrepancyEntity {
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
  readonly reportedAt: Date;
  readonly resolutionStatus: "open" | "resolved_short_ship" | "resolved_cancelled";
  readonly targetQuarantineBinId: string | null;
  readonly resolvedByUserId: string | null;
  readonly resolvedAt: Date | null;
  readonly resolutionReasonCode: string | null;
  readonly resolutionReasonExplanation: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OutboundOrderDirectoryItem {
  readonly id: string;
  readonly warehouseId: string;
  readonly orderNumber: string;
  readonly partnerId: string;
  readonly partnerName: string;
  readonly status: OutboundOrderStatus;
  readonly isVip: boolean;
  readonly isShortShipped: boolean;
  readonly holdKind: OutboundHoldKind | null;
  readonly lineCount: number;
  readonly parcelCount: number;
  readonly totalRequestedQuantity: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OutboundOrderDetailLine {
  readonly id: string;
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly trackBatches: boolean;
  readonly skuPackagingId: string | null;
  readonly requestedQuantity: number;
}

export interface OutboundOrderDetailAllocation {
  readonly id: string;
  readonly outboundOrderLineId: string;
  readonly skuId: string;
  readonly skuCode: string;
  readonly batchId: string | null;
  readonly batchNumber: string | null;
  readonly expiryDate: string | null;
  readonly isBatchHeld: boolean;
  readonly stage: OutboundAllocationStage;
  readonly locationType: "bin" | "cart_user";
  readonly locationId: string;
  readonly canonicalAddress: string | null;
  readonly pickSequence: number | null;
  readonly isBinFrozen: boolean;
  readonly quantity: number;
}

export interface OutboundOrderDetailParcel {
  readonly id: string;
  readonly parcelSequence: number;
  readonly totalParcels: number;
  readonly parcelBarcode: string;
  readonly expeditionBinId: string;
  readonly expeditionBinCode: string;
  readonly status: "active" | "shipped" | "voided";
  readonly items: readonly {
    readonly id: string;
    readonly outboundOrderLineId: string;
    readonly skuId: string;
    readonly skuCode: string;
    readonly batchId: string | null;
    readonly batchNumber: string | null;
    readonly quantity: number;
  }[];
}

export interface OutboundOrderDetailTask {
  readonly id: string;
  readonly taskType: string;
  readonly status: string;
  readonly sourceOrigin: string;
  readonly needsTargetBin: boolean;
  readonly isVip: boolean;
  readonly sourceBinId: string | null;
  readonly targetBinId: string | null;
  readonly skuId: string | null;
  readonly batchId: string | null;
  readonly quantity: number | null;
  readonly assignedToUserId: string | null;
  readonly pickedUpAt: Date | null;
  readonly createdAt: Date;
}

export interface OutboundOrderDetailDto {
  readonly order: OutboundOrderEntity;
  readonly partnerName: string;
  readonly lines: readonly OutboundOrderDetailLine[];
  readonly allocations: readonly OutboundOrderDetailAllocation[];
  readonly parcels: readonly OutboundOrderDetailParcel[];
  readonly discrepancies: readonly OutboundDiscrepancyEntity[];
  readonly tasks?: readonly OutboundOrderDetailTask[];
}
