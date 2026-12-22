import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const SHORT_SHIP_REASON_CODES = [
  "stock_not_found",
  "damaged_on_shelf",
  "expired_on_shelf",
  "batch_hold_blocked",
  "partial_stock_approved",
  "other",
] as const;
export type ShortShipReasonCode = (typeof SHORT_SHIP_REASON_CODES)[number];

export const CHECKER_DISCREPANCY_REASON_CODES = [
  "missing_units",
  "damaged_during_picking",
  "wrong_sku_or_batch",
  "packaging_damaged",
  "other",
] as const;
export type CheckerDiscrepancyReasonCode = (typeof CHECKER_DISCREPANCY_REASON_CODES)[number];

export const OUTBOUND_CANCEL_REASON_CODES = [
  "customer_cancelled",
  "out_of_stock_unresolvable",
  "damaged_or_expired_lot",
  "order_entry_error",
  "other",
] as const;
export type OutboundCancelReasonCode = (typeof OUTBOUND_CANCEL_REASON_CODES)[number];

export const SUPERVISOR_HOLD_RESOLUTION_REASON_CODES = [
  "bin_unfrozen_resumed",
  "batch_hold_lifted",
  "replenished_reallocated",
  "approved_short_ship",
  "cancelled_by_supervisor",
  "other",
] as const;
export type SupervisorHoldResolutionReasonCode =
  (typeof SUPERVISOR_HOLD_RESOLUTION_REASON_CODES)[number];

export type OutboundReasonCatalog =
  | "short_ship"
  | "checker_discrepancy"
  | "cancel"
  | "supervisor_resolution";

export type OutboundReasonCode =
  | ShortShipReasonCode
  | CheckerDiscrepancyReasonCode
  | OutboundCancelReasonCode
  | SupervisorHoldResolutionReasonCode;

const CATALOG_ALLOW_LISTS: Record<OutboundReasonCatalog, readonly string[]> = {
  short_ship: SHORT_SHIP_REASON_CODES,
  checker_discrepancy: CHECKER_DISCREPANCY_REASON_CODES,
  cancel: OUTBOUND_CANCEL_REASON_CODES,
  supervisor_resolution: SUPERVISOR_HOLD_RESOLUTION_REASON_CODES,
};

export interface ValidatedOutboundReason {
  readonly reasonCode: OutboundReasonCode;
  readonly reasonExplanation: string | null;
}

export function validateOutboundReasonCode(input: {
  readonly catalog: OutboundReasonCatalog;
  readonly reasonCode: string;
  readonly reasonExplanation?: string | null;
}): Result<ValidatedOutboundReason, AppError> {
  const allowList = CATALOG_ALLOW_LISTS[input.catalog];
  if (!allowList.includes(input.reasonCode)) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        `Invalid reason code '${input.reasonCode}' for '${input.catalog}'.`,
        { catalog: input.catalog, reasonCode: input.reasonCode },
      ),
    );
  }

  const trimmedExplanation = input.reasonExplanation?.trim() ?? null;
  if (input.reasonCode === "other" && (!trimmedExplanation || trimmedExplanation.length === 0)) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "A non-empty explanation is required when reason code 'other' is selected.",
        { catalog: input.catalog },
      ),
    );
  }

  return ok({
    reasonCode: input.reasonCode as OutboundReasonCode,
    reasonExplanation:
      trimmedExplanation && trimmedExplanation.length > 0 ? trimmedExplanation : null,
  });
}
