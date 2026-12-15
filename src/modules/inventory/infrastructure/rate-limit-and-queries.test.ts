import { readFileSync } from "node:fs";
import path from "node:path";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  buildLedgerCursorCondition,
  buildPutawayRuleCursorCondition,
  buildReconciliationSummary,
  clampInventoryCursorLimit,
  computeWriteRateLimitDecision,
  decodeLedgerCursor,
  decodePutawayRuleCursor,
  encodeLedgerCursor,
  encodePutawayRuleCursor,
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
        physicalAndCartOnHandTotal: 42,
        netBoundaryLedgerDelta: 42,
      }),
    ).toEqual({
      physicalAndCartOnHandTotal: 42,
      netBoundaryLedgerDelta: 42,
      discrepancy: 0,
    });

    expect(
      buildReconciliationSummary({
        physicalAndCartOnHandTotal: 0,
        netBoundaryLedgerDelta: 0,
      }),
    ).toEqual({
      physicalAndCartOnHandTotal: 0,
      netBoundaryLedgerDelta: 0,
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

    // Rejects malformed non-UUID cursor ids safely (no PostgreSQL 22P02).
    expect(decodeLedgerCursor("2026-12-14T12:00:00.000Z|not-a-uuid")).toBeNull();
    expect(
      decodeLedgerCursor("2026-12-14T12:00:00.000Z|01940000-0000-7000-8000-000000000010"),
    ).not.toBeNull();

    // Composite putaway rule cursor encodes (priorityRank, createdAt, id) for forward & backward paging.
    const ruleCursor = encodePutawayRuleCursor(
      10,
      new Date("2026-12-14T12:00:00.000Z"),
      "01940000-0000-7000-8000-000000000020",
    );
    const decodedRule = decodePutawayRuleCursor(ruleCursor);
    expect(decodedRule).toEqual({
      priorityRank: 10,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
      createdAtIso: "2026-12-14T12:00:00.000Z",
      id: "01940000-0000-7000-8000-000000000020",
    });
    expect(decodePutawayRuleCursor("10|2026-12-14T12:00:00.000Z|bad-uuid")).toBeNull();

    if (decodedRule) {
      const forwardRuleSql = dialect.sqlToQuery(
        buildPutawayRuleCursorCondition(decodedRule, "after"),
      );
      expect(forwardRuleSql.sql).toContain('"priority_rank" >');
      const backwardRuleSql = dialect.sqlToQuery(
        buildPutawayRuleCursorCondition(decodedRule, "before"),
      );
      expect(backwardRuleSql.sql).toContain('"priority_rank" <');
    }

    const queryMethods = Object.getOwnPropertyNames(InventoryQueryRepository.prototype);
    expect(queryMethods).toContain("listStockQuants");
    expect(queryMethods).toContain("listStockLedgerEntries");
    expect(queryMethods).toContain("listPutawayRules");
  });

  it("preserves TIMESTAMPTZ microsecond precision in keyset cursors, uses ::bigint sums, and supports locationId", () => {
    const microIso = "2026-12-14T12:00:00.123456Z";
    const ruleId = "01940000-0000-7000-8000-000000000020";
    const ledgerCursor = encodeLedgerCursor(microIso, ruleId);
    const decodedLedger = decodeLedgerCursor(ledgerCursor);
    expect(decodedLedger?.createdAtIso).toBe(microIso);

    const ruleCursor = encodePutawayRuleCursor(10, microIso, ruleId);
    const decodedRuleMicro = decodePutawayRuleCursor(ruleCursor);
    expect(decodedRuleMicro?.createdAtIso).toBe(microIso);

    const ledgerRepoSource = readFileSync(
      path.join(import.meta.dirname, "stock-ledger-repository.ts"),
      "utf8",
    );
    const queryRepoSource = readFileSync(
      path.join(import.meta.dirname, "inventory-query-repository.ts"),
      "utf8",
    );
    expect(ledgerRepoSource).not.toContain("::int");
    expect(queryRepoSource).not.toContain("::int");
    expect(queryRepoSource).toContain("filters.locationId");
    expect(queryRepoSource).toContain("ilike(batches.batchNumber, pattern)");
  });

  it("rejects calendar-invalid ISO rollover dates and year 0000 in both keyset cursor decoders and accepts valid dates", () => {
    const validId = "01940000-0000-7000-8000-000000000020";
    expect(decodeLedgerCursor(`2026-02-31T00:00:00.000000Z|${validId}`)).toBeNull();
    expect(decodePutawayRuleCursor(`10|2026-02-31T00:00:00.000000Z|${validId}`)).toBeNull();
    expect(decodeLedgerCursor(`0000-01-01T00:00:00Z|${validId}`)).toBeNull();
    expect(decodePutawayRuleCursor(`10|0000-01-01T00:00:00.000000Z|${validId}`)).toBeNull();
    expect(decodeLedgerCursor(`0001-01-01T00:00:00Z|${validId}`)).not.toBeNull();
    expect(decodeLedgerCursor(`2024-02-29T23:59:59.123456Z|${validId}`)).not.toBeNull();
    expect(decodePutawayRuleCursor(`10|2024-02-29T23:59:59.123456Z|${validId}`)).not.toBeNull();
  });

  it("rejects priorityRank values above MAX_POSTGRES_INT4 in decodePutawayRuleCursor", () => {
    const validId = "01940000-0000-7000-8000-000000000020";
    expect(decodePutawayRuleCursor(`2147483648|2026-12-14T12:00:00.000Z|${validId}`)).toBeNull();
    expect(decodePutawayRuleCursor(`9999999999999|2026-12-14T12:00:00.000Z|${validId}`)).toBeNull();
    expect(
      decodePutawayRuleCursor(`2147483647|2026-12-14T12:00:00.000Z|${validId}`),
    ).not.toBeNull();
  });
});
