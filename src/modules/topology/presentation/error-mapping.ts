import type { AppError } from "@/shared/errors";
import { TOPOLOGY_ERROR_REASONS } from "../domain";

const REASON_TO_MESSAGE_KEY: Readonly<Record<string, string>> = {
  [TOPOLOGY_ERROR_REASONS.VALIDATION_FAILED]: "errors.reasons.topology_validation_failed",
  [TOPOLOGY_ERROR_REASONS.SYSTEM_ADMIN_REQUIRED]: "errors.reasons.topology_system_admin_required",
  [TOPOLOGY_ERROR_REASONS.SUPERVISOR_REQUIRED]: "errors.reasons.topology_supervisor_required",
  [TOPOLOGY_ERROR_REASONS.RESOURCE_NOT_FOUND]: "errors.reasons.topology_resource_not_found",
  [TOPOLOGY_ERROR_REASONS.ZONE_CODE_DUPLICATE]: "errors.reasons.topology_zone_code_duplicate",
  [TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_IMMUTABLE]:
    "errors.reasons.topology_zone_populated_immutable",
  [TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_DELETE_BLOCKED]:
    "errors.reasons.topology_zone_populated_delete_blocked",
  [TOPOLOGY_ERROR_REASONS.BIN_ADDRESS_DUPLICATE]: "errors.reasons.topology_bin_address_duplicate",
  [TOPOLOGY_ERROR_REASONS.BIN_FROZEN_BLOCKED]: "errors.reasons.topology_bin_frozen_blocked",
  [TOPOLOGY_ERROR_REASONS.BIN_INACTIVE_EDIT_BLOCKED]:
    "errors.reasons.topology_bin_inactive_edit_blocked",
  [TOPOLOGY_ERROR_REASONS.BIN_ALREADY_INACTIVE]: "errors.reasons.topology_bin_already_inactive",
  [TOPOLOGY_ERROR_REASONS.BIN_ALREADY_ACTIVE]: "errors.reasons.topology_bin_already_active",
  [TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK]: "errors.reasons.topology_bin_has_active_stock",
  [TOPOLOGY_ERROR_REASONS.BIN_HAS_OPEN_TASKS]: "errors.reasons.topology_bin_has_open_tasks",
  [TOPOLOGY_ERROR_REASONS.BIN_HAS_HISTORY_USE_DEACTIVATE]:
    "errors.reasons.topology_bin_has_history_use_deactivate",
  [TOPOLOGY_ERROR_REASONS.BIN_INACTIVE_FREEZE_BLOCKED]:
    "errors.reasons.topology_bin_inactive_freeze_blocked",
  [TOPOLOGY_ERROR_REASONS.BIN_ALREADY_FROZEN]: "errors.reasons.topology_bin_already_frozen",
  [TOPOLOGY_ERROR_REASONS.BIN_ALREADY_UNFROZEN]: "errors.reasons.topology_bin_already_unfrozen",
  [TOPOLOGY_ERROR_REASONS.CUSTOM_BIN_QUOTA_EXCEEDED]:
    "errors.reasons.topology_custom_bin_quota_exceeded",
  [TOPOLOGY_ERROR_REASONS.SANDBOX_BIN_QUOTA_EXCEEDED]:
    "errors.reasons.topology_sandbox_bin_quota_exceeded",
  [TOPOLOGY_ERROR_REASONS.BULK_RATE_LIMIT_EXCEEDED]:
    "errors.reasons.topology_bulk_rate_limit_exceeded",
};

export interface ResolvedTopologyError {
  readonly errorKey: string;
  readonly errorParams?: Readonly<Record<string, string | number>>;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
}

export function resolveTopologyError(error: AppError): ResolvedTopologyError {
  const details = error.details;
  const reason = typeof details?.reason === "string" ? details.reason : null;
  const errorKey =
    reason && REASON_TO_MESSAGE_KEY[reason]
      ? REASON_TO_MESSAGE_KEY[reason]
      : `errors.${error.code}`;

  const errorParams: Record<string, string | number> = {};
  const retryAfter =
    typeof details?.retry_after_seconds === "number"
      ? details.retry_after_seconds
      : typeof details?.retryAfterSeconds === "number"
        ? details.retryAfterSeconds
        : undefined;
  if (retryAfter !== undefined) {
    errorParams.seconds = retryAfter;
  }
  if (typeof details?.remaining_active_bins === "number") {
    errorParams.remaining = details.remaining_active_bins;
  }
  const conflictingAddress =
    typeof details?.conflictingAddress === "string"
      ? details.conflictingAddress
      : typeof details?.conflicting_address === "string"
        ? details.conflicting_address
        : typeof details?.canonical_address === "string"
          ? details.canonical_address
          : undefined;
  if (conflictingAddress !== undefined) {
    errorParams.address = conflictingAddress;
  }
  if (typeof details?.total_bin_count === "number") {
    errorParams.count = details.total_bin_count;
  }

  let fieldErrors: Readonly<Record<string, readonly string[]>> | undefined;
  const rawFieldErrors = details?.fieldErrors;
  if (typeof rawFieldErrors === "object" && rawFieldErrors !== null) {
    const normalized: Record<string, readonly string[]> = {};
    for (const [key, value] of Object.entries(rawFieldErrors)) {
      if (Array.isArray(value)) {
        normalized[key] = value.map(String);
      } else if (typeof value === "string") {
        normalized[key] = [value];
      }
    }
    fieldErrors = normalized;
  }

  return {
    errorKey,
    errorParams: Object.keys(errorParams).length > 0 ? errorParams : undefined,
    fieldErrors,
  };
}

export function translateTopologyFieldError(
  translate: (key: string) => string,
  rawKey: string | undefined,
): string | undefined {
  if (!rawKey) return undefined;
  if (rawKey.startsWith("topology.validation.") || rawKey.startsWith("errors.")) {
    return translate(rawKey);
  }
  return translate("errors.reasons.topology_validation_failed");
}
