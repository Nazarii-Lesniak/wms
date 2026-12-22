import {
  type AppError,
  type AppErrorCode,
  createAppError,
  err,
  ok,
  type Result,
} from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";

export function mapAppErrorToHttpStatus(code: AppErrorCode): number {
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
    case "TASK_ALREADY_CLAIMED":
    case "LOCATION_FROZEN":
    case "INSUFFICIENT_STOCK":
    case "QUOTA_EXCEEDED":
      return 409;
    case "RATE_LIMITED":
      return 429;
    case "INTERNAL_ERROR":
      return 500;
  }
}

export function toErrorEnvelope(error: AppError) {
  return {
    code: error.code,
    message: error.message,
    ...(error.details ? { details: error.details } : {}),
  };
}

export const MAX_POSTGRES_INT4 = 2_147_483_647;

export function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function toOpenApiCursorPage<TItem>(page: {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly hasPrev?: boolean;
  readonly nextCursor: string | null;
}) {
  return {
    items: page.items,
    has_next: page.hasNext,
    has_prev: page.hasPrev ?? false,
    next_cursor: page.nextCursor,
  };
}

export function validateIdempotencyKeyHeader(
  rawHeader: string | null | undefined,
): Result<string, AppError> {
  const trimmed = rawHeader?.trim() ?? "";
  if (!trimmed || !isValidUuid(trimmed)) {
    return err(
      createAppError("VALIDATION_ERROR", "A valid UUID Idempotency-Key header is required.", {
        field: "Idempotency-Key",
      }),
    );
  }
  return ok(trimmed);
}
