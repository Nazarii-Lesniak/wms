export const APP_ERROR_CODES = [
  "INSUFFICIENT_STOCK",
  "LOCATION_FROZEN",
  "TASK_ALREADY_CLAIMED",
  "QUOTA_EXCEEDED",
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export interface AppError {
  readonly code: AppErrorCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export type Result<TValue, TError = AppError> =
  | { readonly ok: true; readonly value: TValue }
  | { readonly ok: false; readonly error: TError };

export function createAppError(
  code: AppErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): AppError {
  return details === undefined ? { code, message } : { code, message, details };
}

export function ok<TValue>(value: TValue): Result<TValue, never> {
  return { ok: true, value };
}

export function err<TError = AppError>(error: TError): Result<never, TError> {
  return { ok: false, error };
}

export function isAppError(candidate: unknown): candidate is AppError {
  if (typeof candidate !== "object" || candidate === null) {
    return false;
  }
  const record = candidate as Record<string, unknown>;
  return (
    typeof record.code === "string" &&
    (APP_ERROR_CODES as readonly string[]).includes(record.code) &&
    typeof record.message === "string"
  );
}
