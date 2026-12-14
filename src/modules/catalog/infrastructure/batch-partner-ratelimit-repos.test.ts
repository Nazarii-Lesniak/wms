import { describe, expect, it } from "vitest";
import {
  BatchHoldEventRepository,
  BatchRepository,
  computeUploadRateLimitDecision,
  PartnerRepository,
  UploadRateLimitRepository,
} from "./index";

describe("T7: batch, append-only hold event, partner, and upload rate-limit repositories", () => {
  it("exports BatchRepository, strictly append-only BatchHoldEventRepository, PartnerRepository, and UploadRateLimitRepository", () => {
    expect(BatchRepository).toBeDefined();
    expect(BatchHoldEventRepository).toBeDefined();
    expect(PartnerRepository).toBeDefined();
    expect(UploadRateLimitRepository).toBeDefined();

    const holdEventMethods = Object.getOwnPropertyNames(BatchHoldEventRepository.prototype);
    expect(holdEventMethods).toContain("listByBatch");
    expect(holdEventMethods).toContain("hasHoldHistory");
    expect(holdEventMethods).toContain("insertEvent");
    for (const methodName of holdEventMethods) {
      expect(methodName.toLowerCase()).not.toContain("update");
      expect(methodName.toLowerCase()).not.toContain("delete");
      expect(methodName.toLowerCase()).not.toContain("remove");
    }
  });

  it("computes trailing 60-second upload rate-limit decisions (15/min) with retryAfterSeconds (AC-06b)", () => {
    const now = new Date("2026-12-13T12:00:30.000Z");

    expect(
      computeUploadRateLimitDecision({
        recentAttemptTimestamps: [],
        now,
      }),
    ).toEqual({ allowed: true, retryAfterSeconds: 0, remainingAttempts: 15 });

    const fifteenAttempts = Array.from(
      { length: 15 },
      (_, index) => new Date(now.getTime() - (25 - index) * 1000),
    );
    const blocked = computeUploadRateLimitDecision({
      recentAttemptTimestamps: fifteenAttempts,
      now,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remainingAttempts).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(35);
  });
});
