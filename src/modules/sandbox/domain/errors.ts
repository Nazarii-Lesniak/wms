import { type AppError, createAppError } from "@/shared/errors";

export const SANDBOX_ERROR_REASONS = {
  PROVISION_FAILED: "sandbox.provision_failed",
  OWNER_REQUIRED: "sandbox.owner_required",
  NOT_SANDBOX_WAREHOUSE: "sandbox.not_sandbox_warehouse",
  RESET_IN_PROGRESS: "sandbox.reset_in_progress",
  RESET_COOLDOWN_ACTIVE: "sandbox.reset_cooldown_active",
  RESET_FAILED: "sandbox.reset_failed",
  INVITE_BLOCKED: "sandbox.invite_blocked",
} as const;

export function sandboxProvisionFailedError(
  message = "Failed to provision Sandbox Warehouse.",
): AppError {
  return createAppError("INTERNAL_ERROR", message, {
    reason: SANDBOX_ERROR_REASONS.PROVISION_FAILED,
  });
}

export function sandboxOwnerRequiredError(
  message = "Only the Warehouse Owner can perform this Sandbox operation.",
): AppError {
  return createAppError("FORBIDDEN", message, {
    reason: SANDBOX_ERROR_REASONS.OWNER_REQUIRED,
  });
}

export function sandboxNotSandboxWarehouseError(
  message = "Sandbox Reset is only allowed on a Sandbox Warehouse, never on a Custom Warehouse.",
): AppError {
  return createAppError("FORBIDDEN", message, {
    reason: SANDBOX_ERROR_REASONS.NOT_SANDBOX_WAREHOUSE,
  });
}

export function sandboxResetInProgressError(
  message = "A Sandbox Reset is already in progress for this warehouse.",
): AppError {
  return createAppError("CONFLICT", message, {
    reason: SANDBOX_ERROR_REASONS.RESET_IN_PROGRESS,
  });
}

export function sandboxResetCooldownActiveError(
  retryAfterSeconds: number,
  scope: "sandbox_reset_short" | "sandbox_reset_daily" = "sandbox_reset_short",
  message = "Sandbox Reset cooldown is active. Please wait before resetting again.",
): AppError {
  return createAppError("RATE_LIMITED", message, {
    reason: SANDBOX_ERROR_REASONS.RESET_COOLDOWN_ACTIVE,
    scope,
    retryAfterSeconds,
  });
}

export function sandboxResetFailedError(
  message = "Sandbox Reset failed and was rolled back.",
): AppError {
  return createAppError("INTERNAL_ERROR", message, {
    reason: SANDBOX_ERROR_REASONS.RESET_FAILED,
  });
}

export function sandboxInviteBlockedError(
  message = "Sandbox Warehouses are strictly solo; invitations and member additions are blocked.",
): AppError {
  return createAppError("FORBIDDEN", message, {
    reason: SANDBOX_ERROR_REASONS.INVITE_BLOCKED,
  });
}
