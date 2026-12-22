import type { DatabaseTransaction } from "@/shared/db/transaction";

export type {
  OutboundCursorPage,
  OutboundDiscrepancyEntity,
  OutboundOrderAllocationEntity,
  OutboundOrderEntity,
  OutboundOrderLineEntity,
  OutboundShippingParcelEntity,
  OutboundShippingParcelItemEntity,
} from "../application/types";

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
