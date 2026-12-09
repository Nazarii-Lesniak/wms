import { type AppError, createAppError, err, type Result } from "@/shared/errors";

export const TOPOLOGY_FREE_TIER_QUOTAS = {
  customActiveBinCap: 100,
  sandboxActiveBinCap: 200,
  bulkMaxBatchSize: 100,
  bulkRateLimitMaxAttempts: 10,
  bulkRateLimitWindowSeconds: 60,
} as const;

export const TOPOLOGY_ERROR_REASONS = {
  VALIDATION_FAILED: "topology.validation_failed",
  SYSTEM_ADMIN_REQUIRED: "topology.system_admin_required",
  SUPERVISOR_REQUIRED: "topology.supervisor_required",
  RESOURCE_NOT_FOUND: "topology.resource_not_found",
  ZONE_CODE_DUPLICATE: "topology.zone_code_duplicate",
  ZONE_POPULATED_IMMUTABLE: "topology.zone_populated_immutable",
  ZONE_POPULATED_DELETE_BLOCKED: "topology.zone_populated_delete_blocked",
  BIN_ADDRESS_DUPLICATE: "topology.bin_address_duplicate",
  BIN_FROZEN_BLOCKED: "topology.bin_frozen_blocked",
  BIN_INACTIVE_EDIT_BLOCKED: "topology.bin_inactive_edit_blocked",
  BIN_ALREADY_INACTIVE: "topology.bin_already_inactive",
  BIN_ALREADY_ACTIVE: "topology.bin_already_active",
  BIN_HAS_ACTIVE_STOCK: "topology.bin_has_active_stock",
  BIN_HAS_OPEN_TASKS: "topology.bin_has_open_tasks",
  BIN_HAS_HISTORY_USE_DEACTIVATE: "topology.bin_has_history_use_deactivate",
  BIN_INACTIVE_FREEZE_BLOCKED: "topology.bin_inactive_freeze_blocked",
  BIN_ALREADY_FROZEN: "topology.bin_already_frozen",
  BIN_ALREADY_UNFROZEN: "topology.bin_already_unfrozen",
  CUSTOM_BIN_QUOTA_EXCEEDED: "topology.custom_bin_quota_exceeded",
  SANDBOX_BIN_QUOTA_EXCEEDED: "topology.sandbox_bin_quota_exceeded",
  BULK_RATE_LIMIT_EXCEEDED: "topology.bulk_rate_limit_exceeded",
} as const;

export type TopologyErrorReason =
  (typeof TOPOLOGY_ERROR_REASONS)[keyof typeof TOPOLOGY_ERROR_REASONS];

export function resolveActiveBinCap(isSandbox: boolean): 100 | 200 {
  return isSandbox
    ? TOPOLOGY_FREE_TIER_QUOTAS.sandboxActiveBinCap
    : TOPOLOGY_FREE_TIER_QUOTAS.customActiveBinCap;
}

export function validationFieldError<T = never>(
  field: string,
  message: string,
): Result<T, AppError> {
  return err(
    createAppError("VALIDATION_ERROR", message, {
      reason: TOPOLOGY_ERROR_REASONS.VALIDATION_FAILED,
      field,
      fieldErrors: { [field]: message },
    }),
  );
}

export function createBinQuotaExceededError(params: {
  readonly isSandbox: boolean;
  readonly activeBinCount: number;
  readonly requestedAdditionalBins: number;
}): AppError {
  const activeBinCap = resolveActiveBinCap(params.isSandbox);
  const remainingActiveBins = Math.max(0, activeBinCap - params.activeBinCount);
  const reason = params.isSandbox
    ? TOPOLOGY_ERROR_REASONS.SANDBOX_BIN_QUOTA_EXCEEDED
    : TOPOLOGY_ERROR_REASONS.CUSTOM_BIN_QUOTA_EXCEEDED;
  const message = params.isSandbox
    ? `Sandbox Warehouse active-Bin ceiling (${activeBinCap}) would be exceeded (remaining: ${remainingActiveBins}, requested: ${params.requestedAdditionalBins}).`
    : `Free-tier Custom Warehouse active-Bin quota (${activeBinCap}) would be exceeded (remaining: ${remainingActiveBins}, requested: ${params.requestedAdditionalBins}).`;

  return createAppError("QUOTA_EXCEEDED", message, {
    reason,
    active_bin_count: params.activeBinCount,
    active_bin_cap: activeBinCap,
    remaining_active_bins: remainingActiveBins,
    requested_additional_bins: params.requestedAdditionalBins,
  });
}
