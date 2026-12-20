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

export function useIdleVisibilityGate(idleTimeoutMs: number = DEFAULT_IDLE_TIMEOUT_MS): {
  isPollingActive: boolean;
  refetchInterval: number | false;
} {
  const [isPollingActive, setIsPollingActive] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let lastActivityAtMs = Date.now();

    const evaluate = () => {
      const active = shouldPollNow({
        isVisible: document.visibilityState === "visible",
        lastActivityAtMs,
        nowMs: Date.now(),
        idleTimeoutMs,
      });
      setIsPollingActive(active);
    };

    const recordActivity = () => {
      lastActivityAtMs = Date.now();
      evaluate();
    };

    window.addEventListener("pointerdown", recordActivity, { passive: true });
    window.addEventListener("keydown", recordActivity, { passive: true });
    window.addEventListener("scroll", recordActivity, { passive: true });
    window.addEventListener("touchstart", recordActivity, { passive: true });
    document.addEventListener("visibilitychange", evaluate);

    evaluate();
    const timer = window.setInterval(evaluate, 5_000);

    return () => {
      window.removeEventListener("pointerdown", recordActivity);
      window.removeEventListener("keydown", recordActivity);
      window.removeEventListener("scroll", recordActivity);
      window.removeEventListener("touchstart", recordActivity);
      document.removeEventListener("visibilitychange", evaluate);
      window.clearInterval(timer);
    };
  }, [idleTimeoutMs]);

  return {
    isPollingActive,
    refetchInterval: isPollingActive ? DEFAULT_POLL_INTERVAL_MS : false,
  };
}
