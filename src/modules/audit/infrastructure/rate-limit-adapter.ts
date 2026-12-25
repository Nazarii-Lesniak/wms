import { consumeRateLimit } from "@/modules/auth";

export interface AuditRateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export interface AuditRateLimitAdapter {
  consumeWriteAttempt(warehouseId: string, userId: string): Promise<AuditRateLimitDecision>;
}

export function createAuditRateLimitAdapter(
  consumeFn: typeof consumeRateLimit = consumeRateLimit,
): AuditRateLimitAdapter {
  return {
    async consumeWriteAttempt(
      warehouseId: string,
      userId: string,
    ): Promise<AuditRateLimitDecision> {
      // Uses the shared persistent 60 writes/min window scoped cleanly to audit writes.
      const result = await consumeFn({
        scope: "outbound_write",
        rawKey: `audit:${warehouseId}:${userId}`,
      });
      return {
        allowed: result.allowed,
        retryAfterSeconds: result.retryAfterSeconds,
      };
    },
  };
}
