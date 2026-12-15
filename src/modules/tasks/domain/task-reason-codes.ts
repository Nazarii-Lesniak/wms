import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const PUTAWAY_OVERRIDE_REASON_CODES = [
  "bin_physically_full",
  "bin_obstructed",
  "damaged_rack",
  "closer_slot",
  "other",
] as const;

export type PutawayOverrideReasonCode = (typeof PUTAWAY_OVERRIDE_REASON_CODES)[number];

export const PUTAWAY_RECLAIM_REASON_CODES = [
  "worker_off_shift",
  "lost_device",
  "role_changed",
  "stalled_cart",
  "other",
] as const;

export type PutawayReclaimReasonCode = (typeof PUTAWAY_RECLAIM_REASON_CODES)[number];

export type TaskReasonKind = "override" | "reclaim";

export interface ValidatedTaskReason {
  reasonCode: PutawayOverrideReasonCode | PutawayReclaimReasonCode;
  reasonExplanation: string | null;
}

export function validateTaskReasonCode(input: {
  kind: TaskReasonKind;
  reasonCode: string | null | undefined;
  reasonExplanation: string | null | undefined;
}): Result<ValidatedTaskReason, AppError> {
  const allowed: readonly string[] =
    input.kind === "override" ? PUTAWAY_OVERRIDE_REASON_CODES : PUTAWAY_RECLAIM_REASON_CODES;

  if (!input.reasonCode || !allowed.includes(input.reasonCode)) {
    return err(
      createAppError("VALIDATION_ERROR", `A valid ${input.kind} reason code is required.`, {
        field: "reasonCode",
      }),
    );
  }

  const trimmedExplanation = input.reasonExplanation?.trim() ?? "";
  if (input.reasonCode === "other" && trimmedExplanation.length === 0) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "An explanation is required when the reason code is 'other'.",
        { field: "reasonExplanation" },
      ),
    );
  }

  return ok({
    reasonCode: input.reasonCode as PutawayOverrideReasonCode | PutawayReclaimReasonCode,
    reasonExplanation: trimmedExplanation.length > 0 ? trimmedExplanation : null,
  });
}
