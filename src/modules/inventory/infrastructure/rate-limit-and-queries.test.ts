import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  buildLedgerCursorCondition,
  buildReconciliationSummary,
  clampInventoryCursorLimit,
  computeWriteRateLimitDecision,
  InventoryQueryRepository,
  toWarehouseUserAdvisoryLockKeys,
  WriteRateLimitRepository,
} from "./index";

describe("T4: inventory write rate limiter and read/query repositories", () => {
  it("enforces <= 60 attempts per 60s window per (user, warehouse) and computes retryAfterSeconds", () => {
    const now = new Date("2026-12-14T12:00:30.000Z");
    const oldestInWindow = new Date("2026-12-14T11:59:40.000Z"); // 50s ago -> 10s left
    const stale = new Date("2026-12-14T11:59:00.000Z"); // 90s ago -> outside 60s window

    const allowedDecision = computeWriteRateLimitDecision({
      recentAttemptTimestamps: [
        stale,
        ...Array.from(
          { length: 59 },
          (_, index) => new Date(oldestInWindow.getTime() + index * 10),
        ),
      ],
      now,
    });
    expect(allowedDecision).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remainingAttempts: 1,
    });

    const blockedDecision = computeWriteRateLimitDecision({
      recentAttemptTimestamps: [
        stale,
        ...Array.from(
          { length: 60 },
          (_, index) => new Date(oldestInWindow.getTime() + index * 10),
        ),
      ],
      now,
    });
    expect(blockedDecision.allowed).toBe(false);
    expect(blockedDecision.retryAfterSeconds).toBe(10);
    expect(blockedDecision.remainingAttempts).toBe(0);

    const keys = toWarehouseUserAdvisoryLockKeys("wh-1", "user-1");
    expect(Number.isInteger(keys.keyOne)).toBe(true);
    expect(Number.isInteger(keys.keyTwo)).toBe(true);
    expect(WriteRateLimitRepository).toBeDefined();
  });

  it("clamps cursor pagination limit to <= 100 and computes zero-sum reconciliation", () => {
    expect(clampInventoryCursorLimit(undefined)).toBe(50);
    expect(clampInventoryCursorLimit(0)).toBe(1);
    expect(clampInventoryCursorLimit(250)).toBe(100);

    expect(
      buildReconciliationSummary({
        totalPhysicalAndCartOnHand: 42,
        netBoundaryOffset: 42,
      }),
    ).toEqual({
      totalPhysicalAndCartOnHand: 42,
      netBoundaryOffset: 42,
      discrepancy: 0,
    });

    expect(
      buildReconciliationSummary({
        totalPhysicalAndCartOnHand: 0,
        netBoundaryOffset: 0,
      }),
    ).toEqual({
      totalPhysicalAndCartOnHand: 0,
      netBoundaryOffset: 0,
      discrepancy: 0,
    });

    const dialect = new PgDialect();
    const condition = buildLedgerCursorCondition({
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
      id: "01940000-0000-7000-8000-000000000010",
    });
    const compiled = dialect.sqlToQuery(condition);
    expect(compiled.sql).toContain("created_at");
    expect(compiled.params).toContain("01940000-0000-7000-8000-000000000010");

    const queryMethods = Object.getOwnPropertyNames(InventoryQueryRepository.prototype);
    expect(queryMethods).toContain("listStockQuants");
    expect(queryMethods).toContain("listStockLedgerEntries");
    expect(queryMethods).toContain("listPutawayRules");
  });
});
