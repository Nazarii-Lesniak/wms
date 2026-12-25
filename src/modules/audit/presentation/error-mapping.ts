import type { AppError } from "@/shared/errors";

const REASON_TO_MESSAGE_KEY: Readonly<Record<string, string>> = {
  stale_claim_token: "audit.errors.staleClaimToken",
  prior_auditor_excluded: "audit.errors.priorAuditorExcluded",
  invalid_cancel_lifecycle: "audit.errors.invalidCancelLifecycle",
  empty_sku_union: "audit.errors.emptySkuUnion",
  segregation_of_duties_violation: "audit.errors.segregationOfDutiesViolation",
  sole_supervisor_reason_required: "audit.errors.soleSupervisorReasonRequired",
  allocated_stock_protected: "audit.errors.allocatedStockProtected",
};

export interface ResolvedAuditError {
  readonly errorKey: string;
  readonly message: string;
}

export function resolveAuditError(error: AppError): ResolvedAuditError {
  const reason = typeof error.details?.reason === "string" ? error.details.reason : null;
  const errorKey =
    reason && REASON_TO_MESSAGE_KEY[reason]
      ? REASON_TO_MESSAGE_KEY[reason]
      : `errors.${error.code}`;

  return {
    errorKey,
    message: error.message,
  };
}
