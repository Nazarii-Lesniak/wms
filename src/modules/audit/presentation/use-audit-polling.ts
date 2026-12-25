"use client";

import { useEffect, useRef } from "react";
import {
  DEFAULT_IDLE_TIMEOUT_MS,
  DEFAULT_POLL_INTERVAL_MS,
  shouldPollNow,
  useIdleVisibilityGate,
} from "@/shared/polling";

export const AUDIT_POLL_INTERVAL_MS = DEFAULT_POLL_INTERVAL_MS;
export const AUDIT_IDLE_TIMEOUT_MS = DEFAULT_IDLE_TIMEOUT_MS;

export function shouldAuditPoll(input: {
  readonly isVisible: boolean;
  readonly lastActivityAtMs: number;
  readonly nowMs: number;
}): boolean {
  return shouldPollNow({
    isVisible: input.isVisible,
    lastActivityAtMs: input.lastActivityAtMs,
    nowMs: input.nowMs,
    idleTimeoutMs: AUDIT_IDLE_TIMEOUT_MS,
  });
}

/**
 * Polls audit queues every 9 seconds only while the browser tab is visible
 * and the user has been active within the last 90 seconds.
 */
export function useAuditPolling(onRefresh: () => void, enabled = true): boolean {
  const { isPollingActive } = useIdleVisibilityGate();
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    if (!enabled || !isPollingActive) {
      return;
    }
    const intervalId = setInterval(() => {
      refreshRef.current();
    }, AUDIT_POLL_INTERVAL_MS);
    return () => {
      clearInterval(intervalId);
    };
  }, [enabled, isPollingActive]);

  return enabled && isPollingActive;
}
