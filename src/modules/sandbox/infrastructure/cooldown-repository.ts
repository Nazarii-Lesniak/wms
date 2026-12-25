import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import {
  SANDBOX_RESET_DAILY_LIMIT,
  SANDBOX_RESET_DAILY_WINDOW_SECONDS,
  SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
} from "../domain";

export interface CooldownCheckResult {
  readonly canResetNow: boolean;
  readonly shortCooldownSeconds: number;
  readonly shortCooldownRemainingSeconds: number;
  readonly dailyResetsLimit: number;
  readonly dailyResetsUsed: number;
  readonly dailyResetsRemaining: number;
  readonly retryAfterSeconds: number;
  readonly triggeringScope: "sandbox_reset_short" | "sandbox_reset_daily" | null;
}

function hashOwnerKey(ownerUserId: string): string {
  return createHash("sha256").update(`sandbox:${ownerUserId}`).digest("hex");
}

interface SqlExecutor {
  execute<TRow extends Record<string, unknown>>(
    query: unknown,
  ): Promise<{ readonly rows: readonly TRow[] }>;
}

export class SandboxCooldownRepository {
  async checkResetCooldown(
    ownerUserId: string,
    now: Date = new Date(),
    dbOverride?: SqlExecutor,
  ): Promise<CooldownCheckResult> {
    const database = dbOverride ?? (getDatabase() as unknown as SqlExecutor);
    const keyHash = hashOwnerKey(ownerUserId);

    const result = await database.execute<{
      short_count: string;
      daily_count: string;
      short_retry_after: string;
      daily_retry_after: string;
    }>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN scope = 'sandbox_reset_short' AND expires_at > ${now} THEN attempt_count ELSE 0 END), 0)::text AS short_count,
        COALESCE(SUM(CASE WHEN scope = 'sandbox_reset_daily' AND expires_at > ${now} THEN attempt_count ELSE 0 END), 0)::text AS daily_count,
        COALESCE(MAX(CASE WHEN scope = 'sandbox_reset_short' AND expires_at > ${now} THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (expires_at - ${now}))))::int ELSE 0 END), 0)::text AS short_retry_after,
        COALESCE(MAX(CASE WHEN scope = 'sandbox_reset_daily' AND expires_at > ${now} THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (expires_at - ${now}))))::int ELSE 0 END), 0)::text AS daily_retry_after
      FROM auth_rate_limits
      WHERE key_hash = ${keyHash}
        AND scope IN ('sandbox_reset_short', 'sandbox_reset_daily')
        AND expires_at > ${now}
    `);

    const row = result.rows[0];
    const shortCount = Number(row?.short_count ?? 0);
    const dailyCount = Number(row?.daily_count ?? 0);
    const shortRetryAfter = Number(row?.short_retry_after ?? 0);
    const dailyRetryAfter = Number(row?.daily_retry_after ?? 0);
    const shortCooldownRemainingSeconds = shortCount >= 1 ? Math.max(1, shortRetryAfter) : 0;
    const dailyResetsUsed = Math.min(SANDBOX_RESET_DAILY_LIMIT, Math.max(0, dailyCount));
    const dailyResetsRemaining = Math.max(0, SANDBOX_RESET_DAILY_LIMIT - dailyResetsUsed);

    if (shortCount >= 1) {
      return {
        canResetNow: false,
        shortCooldownSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
        shortCooldownRemainingSeconds,
        dailyResetsLimit: SANDBOX_RESET_DAILY_LIMIT,
        dailyResetsUsed,
        dailyResetsRemaining,
        retryAfterSeconds: shortCooldownRemainingSeconds,
        triggeringScope: "sandbox_reset_short",
      };
    }
    if (dailyCount >= SANDBOX_RESET_DAILY_LIMIT) {
      const retryAfterSeconds = Math.max(1, dailyRetryAfter);
      return {
        canResetNow: false,
        shortCooldownSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
        shortCooldownRemainingSeconds: 0,
        dailyResetsLimit: SANDBOX_RESET_DAILY_LIMIT,
        dailyResetsUsed,
        dailyResetsRemaining: 0,
        retryAfterSeconds,
        triggeringScope: "sandbox_reset_daily",
      };
    }

    return {
      canResetNow: true,
      shortCooldownSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
      shortCooldownRemainingSeconds: 0,
      dailyResetsLimit: SANDBOX_RESET_DAILY_LIMIT,
      dailyResetsUsed,
      dailyResetsRemaining,
      retryAfterSeconds: 0,
      triggeringScope: null,
    };
  }

  async recordResetCommitInTx(
    transaction: DatabaseTransaction,
    ownerUserId: string,
    now: Date = new Date(),
  ): Promise<void> {
    const keyHash = hashOwnerKey(ownerUserId);
    const shortExpiresAt = new Date(now.getTime() + SANDBOX_RESET_SHORT_COOLDOWN_SECONDS * 1000);
    const dailyWindowStart = new Date(
      Math.floor(now.getTime() / (SANDBOX_RESET_DAILY_WINDOW_SECONDS * 1000)) *
        SANDBOX_RESET_DAILY_WINDOW_SECONDS *
        1000,
    );
    const dailyExpiresAt = new Date(
      dailyWindowStart.getTime() + SANDBOX_RESET_DAILY_WINDOW_SECONDS * 1000,
    );

    const executor = transaction as unknown as SqlExecutor;
    await executor.execute(sql`
      INSERT INTO auth_rate_limits (scope, key_hash, window_start, attempt_count, expires_at)
      VALUES ('sandbox_reset_short', ${keyHash}, ${now}, 1, ${shortExpiresAt})
      ON CONFLICT (scope, key_hash, window_start)
      DO UPDATE SET
        attempt_count = auth_rate_limits.attempt_count + 1,
        expires_at = EXCLUDED.expires_at
    `);

    await executor.execute(sql`
      INSERT INTO auth_rate_limits (scope, key_hash, window_start, attempt_count, expires_at)
      VALUES ('sandbox_reset_daily', ${keyHash}, ${dailyWindowStart}, 1, ${dailyExpiresAt})
      ON CONFLICT (scope, key_hash, window_start)
      DO UPDATE SET
        attempt_count = auth_rate_limits.attempt_count + 1,
        expires_at = EXCLUDED.expires_at
    `);
  }
}
