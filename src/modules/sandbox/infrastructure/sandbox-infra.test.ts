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
      if (entry.movementKind === "quality_conversion") {
        expect(entry.fromLocationType).toBe("bin");
        expect(entry.toLocationType).toBe("bin");
        expect(entry.fromLocationId).toBe(entry.toLocationId);
        expect(entry.sourceQualityStatus).not.toBeNull();
      } else {
        expect(entry.sourceQualityStatus).toBeNull();
        expect(
          entry.fromLocationType === entry.toLocationType &&
            entry.fromLocationId === entry.toLocationId,
        ).toBe(false);
      }
    }
    for (const quant of mapped.stockQuants) {
      expect(["bin", "cart_user"]).toContain(quant.locationType);
    }
  });

  it("persists all baseline tables with valid PostgreSQL CHECK values in seedBaselineInTx", async () => {
    const baseline = buildDeterministicSandboxBaseline(
      "01950000-0000-7000-8000-000000000001",
      "01950000-0000-7000-8000-000000000002",
      new Date("2026-12-25T12:00:00.000Z"),
    );
    const insertedValuesByTable = new Map<unknown, unknown[]>();
    const makeChain = () => ({
      where: vi.fn().mockResolvedValue([]),
      returning: vi.fn().mockResolvedValue([]),
    });
    const tx = {
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((rows: unknown[]) => {
          const list = insertedValuesByTable.get(table) ?? [];
          list.push(...(Array.isArray(rows) ? rows : [rows]));
          insertedValuesByTable.set(table, list);
          return Promise.resolve([]);
        }),
      })),
      update: vi.fn(() => ({ set: vi.fn(() => makeChain()) })),
      delete: vi.fn(() => makeChain()),
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn().mockResolvedValue([]),
        })),
      })),
      execute: vi.fn().mockResolvedValue({ rows: [{}] }),
    };

    const repo = new SandboxWipeAndSeedRepository();
    await repo.seedBaselineInTx(tx as never, baseline);

    const allInserted = Array.from(insertedValuesByTable.values()).flat() as Record<
      string,
      unknown
    >[];
    const freezeHoldRows = allInserted.filter((row) => "holdOrigin" in row);
    expect(freezeHoldRows.length).toBeGreaterThanOrEqual(2);
    for (const hold of freezeHoldRows) {
      expect(["manual", "short_pick", "cycle_count"]).toContain(hold.holdOrigin);
      expect([
        "damaged_rack_safety_hazard",
        "quality_contamination_hold",
        "inventory_discrepancy_cycle_count",
        "blocked_access_maintenance",
        "short_pick_discrepancy",
        "other",
      ]).toContain(hold.reasonCode);
    }

    const taskRows = allInserted.filter((row) => "taskType" in row);
    expect(taskRows.length).toBeGreaterThanOrEqual(3);
    for (const task of taskRows) {
      expect(["open", "in_progress", "bound_pending", "completed", "cancelled"]).toContain(
        task.status,
      );
      if (task.taskType === "putaway") {
        expect(task.sourceOrigin).toBe("inbound_receipt");
        expect(task.sourceReceiptBatchId).toBeTruthy();
        if (task.status === "open" && task.targetBinId) {
          expect(task.expectedCommitmentId).toBeTruthy();
        }
      }
      if (task.taskType === "blind_recount") {
        expect(["short_pick_freeze", "cycle_count_campaign", "recount_rejection"]).toContain(
          task.sourceOrigin,
        );
        expect(task.skuId).toBeNull();
        expect(task.quantity).toBeNull();
        if (task.status === "in_progress") {
          expect(task.claimToken).toBeTruthy();
        }
      }
    }

    expect(allInserted.some((row) => "asnLineId" in row && "idempotencyKey" in row)).toBe(true);
    expect(allInserted.some((row) => "selectionMode" in row && "totalBinsCount" in row)).toBe(true);
    const campaignBinRows = allInserted.filter((row) => "campaignId" in row && "linkStatus" in row);
    expect(campaignBinRows.length).toBeGreaterThanOrEqual(1);
    for (const campaignBin of campaignBinRows) {
      expect(["active", "completed", "cancelled", "detached"]).toContain(campaignBin.linkStatus);
    }
    expect(allInserted.some((row) => "selfApprovalBadge" in row)).toBe(true);
    expect(allInserted.some((row) => "discrepancyKind" in row)).toBe(true);
    expect(allInserted.some((row) => "outboundOrderLineId" in row && "stage" in row)).toBe(true);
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
    expect(allowed).toEqual({
      canResetNow: true,
      shortCooldownSeconds: 60,
      shortCooldownRemainingSeconds: 0,
      dailyResetsLimit: 10,
      dailyResetsUsed: 2,
      dailyResetsRemaining: 8,
      retryAfterSeconds: 0,
      triggeringScope: null,
    });

    const mockDbBlocked = {
      execute: vi.fn().mockResolvedValue({
        rows: [
          { short_count: "1", daily_count: "2", short_retry_after: "45", daily_retry_after: "0" },
        ],
      }),
    };
    const blocked = await repo.checkResetCooldown("user-1", now, mockDbBlocked as never);
    expect(blocked).toEqual({
      canResetNow: false,
      shortCooldownSeconds: 60,
      shortCooldownRemainingSeconds: 45,
      dailyResetsLimit: 10,
      dailyResetsUsed: 2,
      dailyResetsRemaining: 8,
      retryAfterSeconds: 45,
      triggeringScope: "sandbox_reset_short",
    });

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
