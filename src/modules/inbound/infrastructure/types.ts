import type { DatabaseTransaction } from "@/shared/db/transaction";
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

export function toDrizzleTransaction(transaction: unknown): DatabaseTransaction {
  return transaction as DatabaseTransaction;
}

export const INBOUND_CURSOR_DEFAULT_LIMIT = 50;
export const INBOUND_CURSOR_MAX_LIMIT = 100;

export function clampInboundCursorLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return INBOUND_CURSOR_DEFAULT_LIMIT;
  }
  return Math.max(1, Math.min(INBOUND_CURSOR_MAX_LIMIT, Math.trunc(limit)));
}

export function isDuplicateAsnNumberError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const pgError = error as { readonly code?: string; readonly constraint?: string };
  return (
    pgError.code === "23505" &&
    (!pgError.constraint || pgError.constraint === "uq_asns_warehouse_asn_number")
  );
}

export interface InboundCursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
}

export interface AsnEntity {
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
  readonly createdByUserId: string;
  readonly releasedByUserId: string | null;
  readonly releasedAt: Date | null;
  readonly receivingStartedAt: Date | null;
  readonly receivingFinishedAt: Date | null;
  readonly closedByUserId: string | null;
  readonly closedAt: Date | null;
  readonly cancelledByUserId: string | null;
  readonly cancelledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AsnLineEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly asnId: string;
  readonly skuId: string;
  readonly skuPackagingId: string | null;
  readonly expectedQuantity: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface InboundReceiptBatchEntity {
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
  readonly createdAt: Date;
}

export interface QuarantineDispositionEntity {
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
  readonly createdAt: Date;
}
