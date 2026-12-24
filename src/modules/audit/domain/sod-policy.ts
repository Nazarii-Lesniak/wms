import {
  PRIOR_VIEW_LOOKBACK_HOURS,
  type SelfApprovalBadge,
  type SelfApprovalReasonCode,
} from "./constants";

export type ApprovalSoDOutcome =
  | { readonly allowed: true; readonly selfApprovalBadge: SelfApprovalBadge | null }
  | {
      readonly allowed: false;
      readonly reason: "segregation_of_duties_violation" | "sole_supervisor_reason_required";
    };

export function evaluateApprovalSoD(input: {
  readonly isSandbox: boolean;
  readonly countedByUserId: string;
  readonly approverUserId: string;
  readonly otherActiveSupervisorOrOwnerCount: number;
  readonly selfApprovalReasonCode?: SelfApprovalReasonCode | null;
  readonly selfApprovalExplanation?: string | null;
}): ApprovalSoDOutcome {
  if (input.countedByUserId !== input.approverUserId) {
    return { allowed: true, selfApprovalBadge: null };
  }
  if (input.isSandbox) {
    return { allowed: true, selfApprovalBadge: "sandbox_self_approved" };
  }
  if (input.otherActiveSupervisorOrOwnerCount > 0) {
    return { allowed: false, reason: "segregation_of_duties_violation" };
  }
  const trimmedExplanation = input.selfApprovalExplanation?.trim() ?? "";
  if (!input.selfApprovalReasonCode || trimmedExplanation.length === 0) {
    return { allowed: false, reason: "sole_supervisor_reason_required" };
  }
  return { allowed: true, selfApprovalBadge: "sole_supervisor_self_approved" };
}

export function evaluateRecountClaimExclusion(input: {
  readonly isSandbox: boolean;
  readonly priorAuditorUserId: string | null;
  readonly claimingUserId: string;
  readonly otherActiveAuditorOrOwnerCount: number;
}):
  | { readonly allowed: true; readonly sameAuditorRecountBadge: boolean }
  | { readonly allowed: false; readonly reason: "prior_auditor_excluded" } {
  if (!input.priorAuditorUserId || input.priorAuditorUserId !== input.claimingUserId) {
    return { allowed: true, sameAuditorRecountBadge: false };
  }
  if (input.isSandbox) {
    return { allowed: true, sameAuditorRecountBadge: true };
  }
  if (input.otherActiveAuditorOrOwnerCount > 0) {
    return { allowed: false, reason: "prior_auditor_excluded" };
  }
  return { allowed: true, sameAuditorRecountBadge: true };
}

export function isPriorViewWithinLookback(
  lastViewedAt: Date | null | undefined,
  referenceNow: Date = new Date(),
  lookbackHours: number = PRIOR_VIEW_LOOKBACK_HOURS,
): boolean {
  if (!lastViewedAt) {
    return false;
  }
  const ageMs = referenceNow.getTime() - lastViewedAt.getTime();
  return ageMs >= 0 && ageMs <= lookbackHours * 60 * 60 * 1000;
}
