import { describe, expect, it } from "vitest";
import { APP_ERROR_CODES, createAppError, err, isAppError, ok } from "@/shared/errors";

describe("AppError and Result helpers", () => {
  it("wraps success values in an ok Result", () => {
    const outcome = ok({ warehouseId: "0194f6a0-0000-7000-8000-000000000001" });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value.warehouseId).toBe("0194f6a0-0000-7000-8000-000000000001");
    }
  });

  it("wraps AppError envelopes in an err Result", () => {
    const appError = createAppError("INSUFFICIENT_STOCK", "Requested quantity exceeds available.", {
      requestedQuantity: 12,
      availableQuantity: 4,
    });
    const outcome = err(appError);

    expect(outcome.ok).toBe(false);
    expect(isAppError(appError)).toBe(true);
    if (!outcome.ok) {
      expect(outcome.error.code).toBe("INSUFFICIENT_STOCK");
      expect(outcome.error.details).toEqual({
        requestedQuantity: 12,
        availableQuantity: 4,
      });
    }
  });

  it("exposes all canonical WMS machine error codes", () => {
    expect(APP_ERROR_CODES).toContain("INSUFFICIENT_STOCK");
    expect(APP_ERROR_CODES).toContain("LOCATION_FROZEN");
    expect(APP_ERROR_CODES).toContain("TASK_ALREADY_CLAIMED");
    expect(APP_ERROR_CODES).toContain("QUOTA_EXCEEDED");
    expect(APP_ERROR_CODES).toContain("VALIDATION_ERROR");
    expect(APP_ERROR_CODES).toContain("FORBIDDEN");
  });

  it("returns false from isAppError for non-AppError values", () => {
    expect(isAppError(null)).toBe(false);
    expect(isAppError(new Error("boom"))).toBe(false);
    expect(isAppError({ code: "UNKNOWN_CODE", message: "nope" })).toBe(false);
  });
});
