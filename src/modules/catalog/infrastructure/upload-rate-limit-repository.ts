import { createHash } from "node:crypto";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import { uploadRateLimitEvents } from "@/shared/db/schema";
import { withTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import {
  THUMBNAIL_UPLOAD_RATE_LIMIT_MAX_ATTEMPTS,
  THUMBNAIL_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
} from "../domain";

export interface UploadRateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
  readonly remainingAttempts: number;
}

export function toAccountAdvisoryLockKeys(accountHolderId: string): {
  readonly keyOne: number;
  readonly keyTwo: number;
} {
  const digest = createHash("sha256").update(`catalog-upload:${accountHolderId}`).digest();
  return {
    keyOne: digest.readInt32BE(0),
    keyTwo: digest.readInt32BE(4),
  };
}

export function computeUploadRateLimitDecision(params: {
  readonly recentAttemptTimestamps: readonly Date[];
  readonly now: Date;
}): UploadRateLimitDecision {
  const windowMs = THUMBNAIL_UPLOAD_RATE_LIMIT_WINDOW_SECONDS * 1000;
  const maxAttempts = THUMBNAIL_UPLOAD_RATE_LIMIT_MAX_ATTEMPTS;
  const activeTimestamps = params.recentAttemptTimestamps
    .filter((timestamp) => timestamp.getTime() > params.now.getTime() - windowMs)
    .sort((left, right) => left.getTime() - right.getTime());

  if (activeTimestamps.length >= maxAttempts) {
    const oldestTimestamp = activeTimestamps[0];
    const retryAfterSeconds = oldestTimestamp
      ? Math.max(1, Math.ceil((oldestTimestamp.getTime() + windowMs - params.now.getTime()) / 1000))
      : THUMBNAIL_UPLOAD_RATE_LIMIT_WINDOW_SECONDS;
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

export class UploadRateLimitRepository {
  async consumeUploadAttempt(
    accountHolderId: string,
    now = new Date(),
  ): Promise<UploadRateLimitDecision> {
    const windowMs = THUMBNAIL_UPLOAD_RATE_LIMIT_WINDOW_SECONDS * 1000;
    const cutoff = new Date(now.getTime() - windowMs);
    const { keyOne, keyTwo } = toAccountAdvisoryLockKeys(accountHolderId);

    return withTransaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(${keyOne}, ${keyTwo})`);

      await transaction
        .delete(uploadRateLimitEvents)
        .where(
          and(
            eq(uploadRateLimitEvents.accountHolderId, accountHolderId),
            lte(uploadRateLimitEvents.createdAt, cutoff),
          ),
        );

      const recentRows = await transaction
        .select({ createdAt: uploadRateLimitEvents.createdAt })
        .from(uploadRateLimitEvents)
        .where(
          and(
            eq(uploadRateLimitEvents.accountHolderId, accountHolderId),
            gt(uploadRateLimitEvents.createdAt, cutoff),
          ),
        )
        .orderBy(asc(uploadRateLimitEvents.createdAt));

      const decision = computeUploadRateLimitDecision({
        recentAttemptTimestamps: recentRows.map((row) => row.createdAt),
        now,
      });

      if (!decision.allowed) {
        return decision;
      }

      await transaction.insert(uploadRateLimitEvents).values({
        id: generateUuidV7(),
        accountHolderId,
        createdAt: now,
      });

      return {
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: Math.max(0, decision.remainingAttempts - 1),
      };
    });
  }
}
