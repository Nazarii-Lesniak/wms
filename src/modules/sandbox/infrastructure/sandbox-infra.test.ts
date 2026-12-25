import { describe, expect, it, vi } from "vitest";
import { buildDeterministicSandboxBaseline } from "../domain";
import {
  createTestSandboxUser,
  mapBaselineToInventorySeedInput,
  SandboxCooldownRepository,
  SandboxPreflightRepository,
  SandboxWipeAndSeedRepository,
} from "./index";

describe("T10: sandbox infrastructure adapters", () => {
  it("provides non-PII createTestSandboxUser factory", () => {
    const user = createTestSandboxUser(1);
    expect(user.email.endsWith(".example.test")).toBe(true);
    expect(user.username).toMatch(/^sandbox_eval_/);
  });

  it("maps domain baseline to inventory facade DTOs with valid PostgreSQL CHECK literals", () => {
    const baseline = buildDeterministicSandboxBaseline(
      "01950000-0000-7000-8000-000000000001",
      "01950000-0000-7000-8000-000000000002",
      new Date("2026-12-25T12:00:00.000Z"),
    );
    const mapped = mapBaselineToInventorySeedInput(baseline);

    expect(mapped.putawayRules.length).toBe(baseline.putawayRules.length);
    expect(mapped.stockLedgerEntries.length).toBe(baseline.stockLedgerEntries.length);
    for (const entry of mapped.stockLedgerEntries) {
      expect([
        "manual_move",
        "adjustment",
        "receipt",
        "pick",
        "putback",
        "dispatch",
        "quality_conversion",
      ]).toContain(entry.movementKind);
      if (entry.fromLocationType !== "bin" && entry.fromLocationType !== "cart_user") {
        expect(entry.fromLocationId).toBeNull();
      }
      if (entry.toLocationType !== "bin" && entry.toLocationType !== "cart_user") {
        expect(entry.toLocationId).toBeNull();
      }
    }
    for (const quant of mapped.stockQuants) {
      expect(["bin", "cart_user"]).toContain(quant.locationType);
    }
  });

  it("checks cooldown read-only and records commit-only cooldown buckets", async () => {
    const repo = new SandboxCooldownRepository();
    const now = new Date("2026-12-25T12:00:00.000Z");

    const mockDbAllowed = {
      execute: vi.fn().mockResolvedValue({
        rows: [
          { short_count: "0", daily_count: "2", short_retry_after: "0", daily_retry_after: "0" },
        ],
      }),
    };
    const allowed = await repo.checkResetCooldown("user-1", now, mockDbAllowed as never);
    expect(allowed).toEqual({ allowed: true, retryAfterSeconds: 0 });

    const mockDbBlocked = {
      execute: vi.fn().mockResolvedValue({
        rows: [
          { short_count: "1", daily_count: "2", short_retry_after: "45", daily_retry_after: "0" },
        ],
      }),
    };
    const blocked = await repo.checkResetCooldown("user-1", now, mockDbBlocked as never);
    expect(blocked).toEqual({ allowed: false, retryAfterSeconds: 45 });

    const executedQueries: unknown[] = [];
    const mockTx = {
      execute: vi.fn((q: unknown) => {
        executedQueries.push(q);
        return Promise.resolve({ rows: [] });
      }),
    };
    await repo.recordResetCommitInTx(mockTx as never, "user-1", now);
    expect(executedQueries.length).toBe(2);
  });

  it("exports SandboxWipeAndSeedRepository and SandboxPreflightRepository", () => {
    expect(typeof SandboxWipeAndSeedRepository).toBe("function");
    expect(typeof SandboxPreflightRepository).toBe("function");
  });
});
