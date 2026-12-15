import { describe, expect, it } from "vitest";
import { mapAppErrorToHttpStatus, validateIdempotencyKeyHeader } from "./http-helpers";

describe("T9: inbound/tasks HTTP error mapping and Idempotency-Key validation", () => {
  it("maps AppErrorCode values to canonical HTTP statuses", () => {
    expect(mapAppErrorToHttpStatus("VALIDATION_ERROR")).toBe(400);
    expect(mapAppErrorToHttpStatus("UNAUTHORIZED")).toBe(401);
    expect(mapAppErrorToHttpStatus("FORBIDDEN")).toBe(403);
    expect(mapAppErrorToHttpStatus("NOT_FOUND")).toBe(404);
    expect(mapAppErrorToHttpStatus("CONFLICT")).toBe(409);
    expect(mapAppErrorToHttpStatus("TASK_ALREADY_CLAIMED")).toBe(409);
    expect(mapAppErrorToHttpStatus("LOCATION_FROZEN")).toBe(409);
    expect(mapAppErrorToHttpStatus("RATE_LIMITED")).toBe(429);
    expect(mapAppErrorToHttpStatus("INTERNAL_ERROR")).toBe(500);
  });

  it("validates UUID Idempotency-Key header", () => {
    expect(validateIdempotencyKeyHeader(null).ok).toBe(false);
    expect(validateIdempotencyKeyHeader("not-a-uuid").ok).toBe(false);
    expect(validateIdempotencyKeyHeader("0194f0b0-0000-7000-8000-000000000001").ok).toBe(true);
  });
});
