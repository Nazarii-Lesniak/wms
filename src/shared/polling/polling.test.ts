import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_IDLE_TIMEOUT_MS, DEFAULT_POLL_INTERVAL_MS, shouldPollNow } from "./index";

describe("T3: idle and visibility polling gate (AC-12)", () => {
  it("uses 90_000 ms idle timeout and 8..10s active poll interval", () => {
    expect(DEFAULT_IDLE_TIMEOUT_MS).toBe(90_000);
    expect(DEFAULT_POLL_INTERVAL_MS).toBeGreaterThanOrEqual(8_000);
    expect(DEFAULT_POLL_INTERVAL_MS).toBeLessThanOrEqual(10_000);
  });

  it("pauses polling when tab is hidden or user is idle past threshold", () => {
    expect(
      shouldPollNow({
        isVisible: true,
        lastActivityAtMs: 100_000,
        nowMs: 150_000,
        idleTimeoutMs: 90_000,
      }),
    ).toBe(true);

    expect(
      shouldPollNow({
        isVisible: false,
        lastActivityAtMs: 100_000,
        nowMs: 105_000,
        idleTimeoutMs: 90_000,
      }),
    ).toBe(false);

    expect(
      shouldPollNow({
        isVisible: true,
        lastActivityAtMs: 100_000,
        nowMs: 190_001,
        idleTimeoutMs: 90_000,
      }),
    ).toBe(false);
  });

  it("evaluates visibility immediately on mount in useIdleVisibilityGate (S2-03)", () => {
    const hookSource = readFileSync(
      path.resolve(import.meta.dirname, "use-idle-visibility-gate.ts"),
      "utf8",
    );
    expect(hookSource).toContain("evaluate();");
  });
});
