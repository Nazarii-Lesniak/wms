import { type AppError, createAppError } from "@/shared/errors";

export const ANALYTICS_ERROR_REASONS = {
  UNSUPPORTED_FILTER: "analytics.unsupported_filter",
  MANAGEMENT_ROLE_REQUIRED: "analytics.management_role_required",
  REFRESH_COOLDOWN_ACTIVE: "analytics.refresh_cooldown_active",
} as const;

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
