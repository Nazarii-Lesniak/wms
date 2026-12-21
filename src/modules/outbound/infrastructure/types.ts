import type { DatabaseTransaction } from "@/shared/db/transaction";
import type {
  OutboundAllocationStage,
  OutboundHoldKind,
  OutboundHoldResolutionAction,
  OutboundOrderStatus,
} from "../domain";

export const OUTBOUND_CURSOR_DEFAULT_LIMIT = 50;
export const OUTBOUND_CURSOR_MAX_LIMIT = 100;

export function toDrizzleTransaction(transaction: unknown): DatabaseTransaction {
  return transaction as DatabaseTransaction;
}

export function clampOutboundCursorLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return OUTBOUND_CURSOR_DEFAULT_LIMIT;
  }
  return Math.max(1, Math.min(OUTBOUND_CURSOR_MAX_LIMIT, Math.trunc(limit)));
}

export interface OutboundCursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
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
