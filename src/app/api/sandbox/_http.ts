import { NextResponse } from "next/server";
import type { AppError } from "@/shared/errors";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export function unauthorizedNoStore(): NextResponse {
  return jsonNoStore({ code: "UNAUTHORIZED", message: "Authentication required." }, 401);
}

export function mapAppErrorToStatus(code: AppError["code"]): number {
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

export function errorNoStore(error: AppError): NextResponse {
  const status = mapAppErrorToStatus(error.code);
  const headers: Record<string, string> = { ...NO_STORE_HEADERS };
  if (status === 429 && typeof error.details?.retryAfterSeconds === "number") {
    headers["Retry-After"] = String(Math.max(1, Math.ceil(error.details.retryAfterSeconds)));
  }
  return NextResponse.json(error, { status, headers });
}

export async function readOptionalLocaleBody(
  request: Request,
): Promise<{ readonly ok: true; readonly locale: string } | { readonly ok: false }> {
  const text = await request.text();
  if (!text.trim()) {
    return { ok: true, locale: "uk" };
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false };
    }
    const locale = (parsed as { readonly locale?: unknown }).locale === "en" ? "en" : "uk";
    return { ok: true, locale };
  } catch {
    return { ok: false };
  }
}
