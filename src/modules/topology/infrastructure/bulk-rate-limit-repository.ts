import { createHash } from "node:crypto";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import { topologyBulkRateLimitEvents } from "@/shared/db/schema";
import { withTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import { TOPOLOGY_FREE_TIER_QUOTAS } from "../domain";

export interface BulkRateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
  readonly remainingAttempts: number;
}

export function toUserAdvisoryLockKeys(userId: string): {
  readonly keyOne: number;
  readonly keyTwo: number;
} {
  const digest = createHash("sha256").update(`topology-bulk:${userId}`).digest();
  return {
    keyOne: digest.readInt32BE(0),
    keyTwo: digest.readInt32BE(4),
  };
}

export function computeBulkRateLimitDecision(params: {
  readonly recentAttemptTimestamps: readonly Date[];
  readonly now: Date;
}): BulkRateLimitDecision {
  const windowMs = TOPOLOGY_FREE_TIER_QUOTAS.bulkRateLimitWindowSeconds * 1000;
  const maxAttempts = TOPOLOGY_FREE_TIER_QUOTAS.bulkRateLimitMaxAttempts;
  const activeTimestamps = params.recentAttemptTimestamps
    .filter((timestamp) => timestamp.getTime() > params.now.getTime() - windowMs)
    .sort((left, right) => left.getTime() - right.getTime());

  if (activeTimestamps.length >= maxAttempts) {
    const oldestTimestamp = activeTimestamps[0];
    const retryAfterSeconds = oldestTimestamp
      ? Math.max(1, Math.ceil((oldestTimestamp.getTime() + windowMs - params.now.getTime()) / 1000))
      : TOPOLOGY_FREE_TIER_QUOTAS.bulkRateLimitWindowSeconds;
    return {
      allowed: false,
      retryAfterSeconds,
      remainingAttempts: 0,
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: maxAttempts - activeTimestamps.length,
  };
}

export function buildBulkRateLimitPruneCondition(userId: string, cutoff: Date) {
  return and(
    eq(topologyBulkRateLimitEvents.userId, userId),
    lte(topologyBulkRateLimitEvents.attemptedAt, cutoff),
  );
}

/**
 * Enforces the 10-attempts / trailing-60s cap per Account Holder across Custom and
 * Sandbox Warehouses combined inside a short pre-flight transaction (ADR-0005).
 */
export class BulkRateLimitRepository {
  async consumeBulkAttempt(userId: string, now: Date = new Date()): Promise<BulkRateLimitDecision> {
    const windowMs = TOPOLOGY_FREE_TIER_QUOTAS.bulkRateLimitWindowSeconds * 1000;
    const cutoff = new Date(now.getTime() - windowMs);
    const { keyOne, keyTwo } = toUserAdvisoryLockKeys(userId);

    return withTransaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(${keyOne}, ${keyTwo})`);

      await transaction
        .delete(topologyBulkRateLimitEvents)
        .where(buildBulkRateLimitPruneCondition(userId, cutoff));

      const recentRows = await transaction
        .select({ attemptedAt: topologyBulkRateLimitEvents.attemptedAt })
        .from(topologyBulkRateLimitEvents)
        .where(
          and(
            eq(topologyBulkRateLimitEvents.userId, userId),
            gt(topologyBulkRateLimitEvents.attemptedAt, cutoff),
          ),
        )
        .orderBy(asc(topologyBulkRateLimitEvents.attemptedAt));

      const decision = computeBulkRateLimitDecision({
        recentAttemptTimestamps: recentRows.map((row) => row.attemptedAt),
        now,
      });

      if (!decision.allowed) {
        return decision;
      }

      await transaction.insert(topologyBulkRateLimitEvents).values({
        id: generateUuidV7(),
        userId,
        attemptedAt: now,
      });

      return {
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: Math.max(0, decision.remainingAttempts - 1),
      };
    });
  }
}
