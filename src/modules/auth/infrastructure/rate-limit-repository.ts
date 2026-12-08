import { createHash } from "node:crypto";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { RATE_LIMIT_POLICIES, type RateLimitScope } from "@/modules/auth/domain";
import { getDatabase } from "@/shared/db/client";
import { authRateLimits } from "@/shared/db/schema";

export interface RateLimitConsumeInput {
  readonly scope: RateLimitScope;
  readonly rawKey: string;
  readonly now?: Date;
}

export interface RateLimitConsumeResult {
  readonly allowed: boolean;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  readonly retryAfterSeconds: number;
}

export function hashRateLimitKey(scope: RateLimitScope, rawKey: string): string {
  return createHash("sha256").update(`${scope}:${rawKey.trim().toLowerCase()}`).digest("hex");
}

export function computeRateLimitWindowStart(now: Date, windowSeconds: number): Date {
  const windowMilliseconds = windowSeconds * 1000;
  const alignedMilliseconds = Math.floor(now.getTime() / windowMilliseconds) * windowMilliseconds;
  return new Date(alignedMilliseconds);
}

export class AuthRateLimitRepository {
  async getAttemptStatus(input: RateLimitConsumeInput): Promise<RateLimitConsumeResult> {
    const policy = RATE_LIMIT_POLICIES[input.scope];
    const now = input.now ?? new Date();
    const keyHash = hashRateLimitKey(input.scope, input.rawKey);
    const windowStart = computeRateLimitWindowStart(now, policy.windowSeconds);
    const expiresAt = new Date(windowStart.getTime() + policy.windowSeconds * 1000);

    const database = getDatabase();
    const rows = await database
      .select({ attemptCount: authRateLimits.attemptCount })
      .from(authRateLimits)
      .where(
        and(
          eq(authRateLimits.scope, input.scope),
          eq(authRateLimits.keyHash, keyHash),
          eq(authRateLimits.windowStart, windowStart),
          gt(authRateLimits.expiresAt, now),
        ),
      )
      .limit(1);

    const attemptCount = rows[0]?.attemptCount ?? 0;
    const allowed = attemptCount < policy.maxAttempts;
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));

    return {
      allowed,
      attemptCount,
      maxAttempts: policy.maxAttempts,
      retryAfterSeconds,
    };
  }

  async consumeAttempt(input: RateLimitConsumeInput): Promise<RateLimitConsumeResult> {
    const policy = RATE_LIMIT_POLICIES[input.scope];
    const now = input.now ?? new Date();
    const keyHash = hashRateLimitKey(input.scope, input.rawKey);
    const windowStart = computeRateLimitWindowStart(now, policy.windowSeconds);
    const expiresAt = new Date(windowStart.getTime() + policy.windowSeconds * 1000);

    const database = getDatabase();

    // Opportunistic expired-row cleanup preserves Neon Free scale-to-zero without cron (ADR-0005).
    await database.delete(authRateLimits).where(lte(authRateLimits.expiresAt, now));

    const inserted = await database
      .insert(authRateLimits)
      .values({
        scope: input.scope,
        keyHash,
        windowStart,
        attemptCount: 1,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: [authRateLimits.scope, authRateLimits.keyHash, authRateLimits.windowStart],
        set: {
          attemptCount: sql`${authRateLimits.attemptCount} + 1`,
        },
      })
      .returning({ attemptCount: authRateLimits.attemptCount });

    const attemptCount = inserted[0]?.attemptCount ?? 1;
    const retryAfterSeconds = Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));

    return {
      allowed: attemptCount <= policy.maxAttempts,
      attemptCount,
      maxAttempts: policy.maxAttempts,
      retryAfterSeconds,
    };
  }
}
