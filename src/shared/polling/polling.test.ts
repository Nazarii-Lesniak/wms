import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_IDLE_TIMEOUT_MS, DEFAULT_POLL_INTERVAL_MS, shouldPollNow } from "./index";
import { attachIdleVisibilityGate } from "./use-idle-visibility-gate";

describe("T3: idle and visibility polling gate (AC-12)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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

  it("evaluates on mount, pauses on visibilitychange/idle > 90s, resumes on activity, and cleans up listeners (AC-12, S1-14)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T08:00:00Z"));

    let visibilityState = "hidden";
    const winListeners = new Map<string, Set<() => void>>();
    const docListeners = new Map<string, Set<() => void>>();
    const states: boolean[] = [];

    const detach = attachIdleVisibilityGate(
      {
        addWindowListener: (type, fn) => {
          const set = winListeners.get(type) ?? new Set();
          set.add(fn);
          winListeners.set(type, set);
        },
        removeWindowListener: (type, fn) => {
          winListeners.get(type)?.delete(fn);
        },
        addDocumentListener: (type, fn) => {
          const set = docListeners.get(type) ?? new Set();
          set.add(fn);
          docListeners.set(type, set);
        },
        removeDocumentListener: (type, fn) => {
          docListeners.get(type)?.delete(fn);
        },
        getVisibilityState: () => visibilityState,
        now: () => Date.now(),
        setIntervalFn: (cb, ms) => setInterval(cb, ms),
        clearIntervalFn: (id) => clearInterval(id as ReturnType<typeof setInterval>),
      },
      (active) => states.push(active),
      90_000,
    );

    // Mount evaluates immediately while hidden -> paused
    expect(states[states.length - 1]).toBe(false);

    // Tab becomes visible -> active
    visibilityState = "visible";
    for (const fn of docListeners.get("visibilitychange") ?? []) fn();
    expect(states[states.length - 1]).toBe(true);

    // Advance 95s with no user activity -> idle pause
    vi.advanceTimersByTime(95_000);
    expect(states[states.length - 1]).toBe(false);

    // User pointer activity -> resumes immediately
    for (const fn of winListeners.get("pointerdown") ?? []) fn();
    expect(states[states.length - 1]).toBe(true);

    // Tab becomes hidden again -> paused immediately
    visibilityState = "hidden";
    for (const fn of docListeners.get("visibilitychange") ?? []) fn();
    expect(states[states.length - 1]).toBe(false);

    // Cleanup removes all listeners
    detach();
    expect(winListeners.get("pointerdown")?.size ?? 0).toBe(0);
    expect(docListeners.get("visibilitychange")?.size ?? 0).toBe(0);
  });
});
