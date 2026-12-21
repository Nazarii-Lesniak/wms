import type { AppError, AppErrorCode } from "@/shared/errors";

export function mapOutboundErrorToHttpStatus(code: AppErrorCode): number {
  switch (code) {
    case "VALIDATION_ERROR":
      return 400;
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "CONFLICT":
    case "INSUFFICIENT_STOCK":
    case "LOCATION_FROZEN":
    case "TASK_ALREADY_CLAIMED":
    case "QUOTA_EXCEEDED":
      return 409;
    case "RATE_LIMITED":
      return 429;
    default:
      return 500;
  }
}

export function toOutboundErrorEnvelope(error: AppError) {
  return {
    code: error.code,
    message: error.message,
    ...(error.details ? { details: error.details } : {}),
  };
}
