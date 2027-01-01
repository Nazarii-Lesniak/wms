import { type AppError, createAppError } from "@/shared/errors";

export const ANALYTICS_ERROR_REASONS = {
  UNSUPPORTED_FILTER: "analytics.unsupported_filter",
  MANAGEMENT_ROLE_REQUIRED: "analytics.management_role_required",
  REFRESH_COOLDOWN_ACTIVE: "analytics.refresh_cooldown_active",
  SCAN_CODE_EMPTY: "analytics.scan_code_empty",
  SCAN_ROLE_NOT_ALLOWED: "analytics.scan_role_not_allowed",
  SCAN_TARGET_NOT_FOUND: "analytics.scan_target_not_found",
} as const;

export function analyticsScanCodeEmptyError(message = "Scan code is required."): AppError {
  return createAppError("VALIDATION_ERROR", message, {
    reason: ANALYTICS_ERROR_REASONS.SCAN_CODE_EMPTY,
    field: "code",
  });
}

export function analyticsScanRoleNotAllowedError(
  message = "Instant scan is available only for Checker, Packer, or Loader / Shipper.",
): AppError {
  return createAppError("FORBIDDEN", message, {
    reason: ANALYTICS_ERROR_REASONS.SCAN_ROLE_NOT_ALLOWED,
  });
}

export function analyticsScanTargetNotFoundError(
  message = "No eligible order found for the scanned code.",
): AppError {
  return createAppError("NOT_FOUND", message, {
    reason: ANALYTICS_ERROR_REASONS.SCAN_TARGET_NOT_FOUND,
  });
}

export function analyticsUnsupportedFilterError(
  field: string,
  message = "Period must be 7, 30, or 90 days and Dead Stock threshold must be 30, 60, or 90 days.",
): AppError {
  return createAppError("VALIDATION_ERROR", message, {
    reason: ANALYTICS_ERROR_REASONS.UNSUPPORTED_FILTER,
    field,
    allowedPeriodDays: [7, 30, 90],
    allowedDeadStockDays: [30, 60, 90],
  });
}

export function analyticsManagementRoleRequiredError(
  message = "Analytical Dashboard is restricted to Warehouse Manager / Supervisor or System Administrator.",
): AppError {
  return createAppError("FORBIDDEN", message, {
    reason: ANALYTICS_ERROR_REASONS.MANAGEMENT_ROLE_REQUIRED,
  });
}

export function analyticsRefreshCooldownActiveError(
  retryAfterSeconds: number,
  message = "Please wait a few seconds before refreshing the Analytical Dashboard again.",
): AppError {
  return createAppError("RATE_LIMITED", message, {
    reason: ANALYTICS_ERROR_REASONS.REFRESH_COOLDOWN_ACTIVE,
    scope: "analytics_manual_refresh",
    retryAfterSeconds,
  });
}
