import { NextResponse } from "next/server";
import type { AppError, AppErrorCode } from "@/shared/errors";

export function mapAuditErrorToHttpStatus(code: AppErrorCode): number {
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
      return 409;
    case "RATE_LIMITED":
      return 429;
    default:
      return 500;
  }
}

export function toAuditErrorResponse(error: AppError) {
  const status = mapAuditErrorToHttpStatus(error.code);
  const body = {
    code: error.code,
    message: error.message,
    ...(error.details ? { details: error.details } : {}),
  };
  return NextResponse.json(body, { status });
}

export function toOpenApiAuditCursorPage<TItem>(page: {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
}) {
  return {
    items: page.items,
    has_next: page.hasNext,
    has_prev: page.hasPrev,
    next_cursor: page.nextCursor,
  };
}

export function unauthorizedAuditResponse() {
  return NextResponse.json(
    { code: "UNAUTHORIZED", message: "Authentication required." },
    { status: 401 },
  );
}

export async function parseAuditJsonBody(
  request: Request,
): Promise<
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly response: NextResponse }
> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { code: "VALIDATION_ERROR", message: "Invalid JSON request body." },
        { status: 400 },
      ),
    };
  }
}
