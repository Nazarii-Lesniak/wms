import { createHash } from "node:crypto";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import { inventoryWriteRateLimitEvents } from "@/shared/db/schema";
import { withTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import {
  INVENTORY_WRITE_RATE_LIMIT_MAX_ATTEMPTS,
  INVENTORY_WRITE_RATE_LIMIT_WINDOW_SECONDS,
} from "../domain";

export interface WriteRateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
  readonly remainingAttempts: number;
}

export function toWarehouseUserAdvisoryLockKeys(
  warehouseId: string,
  userId: string,
): {
  readonly keyOne: number;
  readonly keyTwo: number;
} {
  const digest = createHash("sha256").update(`inventory-write:${warehouseId}:${userId}`).digest();
  return {
    keyOne: digest.readInt32BE(0),
    keyTwo: digest.readInt32BE(4),
  };
}

export function computeWriteRateLimitDecision(params: {
  readonly recentAttemptTimestamps: readonly Date[];
  readonly now: Date;
}): WriteRateLimitDecision {
  const windowMs = INVENTORY_WRITE_RATE_LIMIT_WINDOW_SECONDS * 1000;
  const maxAttempts = INVENTORY_WRITE_RATE_LIMIT_MAX_ATTEMPTS;
  const activeTimestamps = params.recentAttemptTimestamps
    .filter((timestamp) => timestamp.getTime() > params.now.getTime() - windowMs)
    .sort((left, right) => left.getTime() - right.getTime());

  if (activeTimestamps.length >= maxAttempts) {
    const oldestTimestamp = activeTimestamps[0];
    const retryAfterSeconds = oldestTimestamp
      ? Math.max(1, Math.ceil((oldestTimestamp.getTime() + windowMs - params.now.getTime()) / 1000))
      : INVENTORY_WRITE_RATE_LIMIT_WINDOW_SECONDS;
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

export class WriteRateLimitRepository {
  async consumeWriteAttempt(
    warehouseId: string,
    userId: string,
    now = new Date(),
  ): Promise<WriteRateLimitDecision> {
    const windowMs = INVENTORY_WRITE_RATE_LIMIT_WINDOW_SECONDS * 1000;
    const cutoff = new Date(now.getTime() - windowMs);
    const { keyOne, keyTwo } = toWarehouseUserAdvisoryLockKeys(warehouseId, userId);

    return withTransaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(${keyOne}, ${keyTwo})`);

      await transaction
        .delete(inventoryWriteRateLimitEvents)
        .where(
          and(
            eq(inventoryWriteRateLimitEvents.warehouseId, warehouseId),
            eq(inventoryWriteRateLimitEvents.userId, userId),
            lte(inventoryWriteRateLimitEvents.attemptedAt, cutoff),
          ),
        );

      const recentRows = await transaction
        .select({ attemptedAt: inventoryWriteRateLimitEvents.attemptedAt })
        .from(inventoryWriteRateLimitEvents)
        .where(
          and(
            eq(inventoryWriteRateLimitEvents.warehouseId, warehouseId),
            eq(inventoryWriteRateLimitEvents.userId, userId),
            gt(inventoryWriteRateLimitEvents.attemptedAt, cutoff),
          ),
        )
        .orderBy(asc(inventoryWriteRateLimitEvents.attemptedAt));

      const decision = computeWriteRateLimitDecision({
        recentAttemptTimestamps: recentRows.map((row) => row.attemptedAt),
        now,
      });

      if (!decision.allowed) {
        return decision;
      }

      await transaction.insert(inventoryWriteRateLimitEvents).values({
        id: generateUuidV7(),
        warehouseId,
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
