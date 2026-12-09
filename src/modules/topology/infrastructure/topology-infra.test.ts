import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  BinFreezeEventRepository,
  BinRepository,
  BulkRateLimitRepository,
  buildBulkRateLimitPruneCondition,
  computeBulkRateLimitDecision,
  escapeLikePattern,
  parseNullableMetricNumber,
  ZoneRepository,
} from "./index";

describe("T5: topology Drizzle repositories and sliding-window bulk rate-limit helpers", () => {
  it("exports all 4 repository classes and enforces strictly append-only BinFreezeEventRepository", () => {
    expect(ZoneRepository).toBeDefined();
    expect(BinRepository).toBeDefined();
    expect(BinFreezeEventRepository).toBeDefined();
    expect(BulkRateLimitRepository).toBeDefined();

    const freezeRepoMethods = Object.getOwnPropertyNames(BinFreezeEventRepository.prototype);
    expect(freezeRepoMethods).toContain("insertEvent");
    expect(freezeRepoMethods).toContain("hasFreezeHistory");
    expect(freezeRepoMethods).toContain("listByBin");
    for (const methodName of freezeRepoMethods) {
      expect(methodName.toLowerCase()).not.toContain("update");
      expect(methodName.toLowerCase()).not.toContain("delete");
      expect(methodName.toLowerCase()).not.toContain("remove");
    }
  });

  it("computes trailing 60s sliding-window rate-limit decisions and exact retryAfterSeconds (AC-06b)", () => {
    const now = new Date("2026-12-09T12:00:30.000Z");

    expect(
      computeBulkRateLimitDecision({
        recentAttemptTimestamps: [],
        now,
      }),
    ).toEqual({ allowed: true, retryAfterSeconds: 0, remainingAttempts: 10 });

    const nineAttempts = Array.from(
      { length: 9 },
      (_, idx) => new Date(now.getTime() - (20 - idx) * 1000),
    );
    expect(
      computeBulkRateLimitDecision({
        recentAttemptTimestamps: nineAttempts,
        now,
      }),
    ).toEqual({ allowed: true, retryAfterSeconds: 0, remainingAttempts: 1 });

    // Oldest of 10 attempts happened 18s ago -> wait 42s
    const tenAttempts = Array.from(
      { length: 10 },
      (_, idx) => new Date(now.getTime() - (18 - idx) * 1000),
    );
    expect(
      computeBulkRateLimitDecision({
        recentAttemptTimestamps: tenAttempts,
        now,
      }),
    ).toEqual({ allowed: false, retryAfterSeconds: 42, remainingAttempts: 0 });
  });

  it("escapes SQL LIKE wildcards safely and parses PostgreSQL NUMERIC strings cleanly", () => {
    expect(escapeLikePattern("stg_01%a\\b")).toBe("stg\\_01\\%a\\\\b");
    expect(parseNullableMetricNumber(null)).toBeNull();
    expect(parseNullableMetricNumber("500.25")).toBe(500.25);
    expect(parseNullableMetricNumber(120)).toBe(120);
  });

  it("scopes bulk rate-limit prune condition by both user_id and attempted_at (F-10)", () => {
    const cutoff = new Date("2026-12-09T11:59:00.000Z");
    const condition = buildBulkRateLimitPruneCondition("user-123", cutoff);
    expect(condition).toBeDefined();
    if (!condition) return;
    const query = new PgDialect().sqlToQuery(condition);
    expect(query.sql).toContain('"user_id"');
    expect(query.sql).toContain('"attempted_at"');
    expect(query.params).toContain("user-123");
  });
});
