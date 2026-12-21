"use client";

import { useEffect, useState } from "react";

export const DEFAULT_IDLE_TIMEOUT_MS = 90_000;
export const DEFAULT_POLL_INTERVAL_MS = 9_000;

export function shouldPollNow(input: {
  isVisible: boolean;
  lastActivityAtMs: number;
  nowMs: number;
  idleTimeoutMs?: number;
}): boolean {
  if (!input.isVisible) {
    return false;
  }
  const threshold = input.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  return input.nowMs - input.lastActivityAtMs <= threshold;
}

export interface IdleVisibilityTarget {
  readonly addWindowListener: (type: string, listener: () => void) => void;
  readonly removeWindowListener: (type: string, listener: () => void) => void;
  readonly addDocumentListener: (type: string, listener: () => void) => void;
  readonly removeDocumentListener: (type: string, listener: () => void) => void;
  readonly getVisibilityState: () => string;
  readonly now: () => number;
  readonly setIntervalFn: (callback: () => void, ms: number) => unknown;
  readonly clearIntervalFn: (id: unknown) => void;
}

export function attachIdleVisibilityGate(
  target: IdleVisibilityTarget,
  onChange: (active: boolean) => void,
  idleTimeoutMs: number = DEFAULT_IDLE_TIMEOUT_MS,
): () => void {
  let lastActivityAtMs = target.now();

  const evaluate = () => {
    const active = shouldPollNow({
      isVisible: target.getVisibilityState() === "visible",
      lastActivityAtMs,
      nowMs: target.now(),
      idleTimeoutMs,
    });
    onChange(active);
  };

  const recordActivity = () => {
    lastActivityAtMs = target.now();
    evaluate();
  };

  target.addWindowListener("pointerdown", recordActivity);
  target.addWindowListener("keydown", recordActivity);
  target.addWindowListener("scroll", recordActivity);
  target.addWindowListener("touchstart", recordActivity);
  target.addDocumentListener("visibilitychange", evaluate);

  evaluate();
  const timer = target.setIntervalFn(evaluate, 5_000);

  return () => {
    target.removeWindowListener("pointerdown", recordActivity);
    target.removeWindowListener("keydown", recordActivity);
    target.removeWindowListener("scroll", recordActivity);
    target.removeWindowListener("touchstart", recordActivity);
    target.removeDocumentListener("visibilitychange", evaluate);
    target.clearIntervalFn(timer);
  };
}

export function useIdleVisibilityGate(idleTimeoutMs: number = DEFAULT_IDLE_TIMEOUT_MS): {
  isPollingActive: boolean;
  refetchInterval: number | false;
} {
  const [isPollingActive, setIsPollingActive] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    return attachIdleVisibilityGate(
      {
        addWindowListener: (type, listener) =>
          window.addEventListener(type, listener, { passive: true }),
        removeWindowListener: (type, listener) => window.removeEventListener(type, listener),
        addDocumentListener: (type, listener) => document.addEventListener(type, listener),
        removeDocumentListener: (type, listener) => document.removeEventListener(type, listener),
        getVisibilityState: () => document.visibilityState,
        now: () => Date.now(),
        setIntervalFn: (cb, ms) => window.setInterval(cb, ms),
        clearIntervalFn: (id) => window.clearInterval(id as number),
      },
      setIsPollingActive,
      idleTimeoutMs,
    );
  }, [idleTimeoutMs]);

  return {
    isPollingActive,
    refetchInterval: isPollingActive ? DEFAULT_POLL_INTERVAL_MS : false,
  };
}
