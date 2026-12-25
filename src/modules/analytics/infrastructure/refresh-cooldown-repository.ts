import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { withTransaction } from "@/shared/db/transaction";
import { ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS } from "../domain";

const ANALYTICS_REFRESH_LOCK_NAMESPACE = 0x414e4c31;

function hashRefreshKey(warehouseId: string, userId: string): string {
  return createHash("sha256").update(`analytics_refresh:${warehouseId}:${userId}`).digest("hex");
}

function deriveRefreshLockKey(keyHash: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < keyHash.length; i++) {
    hash ^= keyHash.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash | 0;
}

export class AnalyticsRefreshCooldownRepository {
  async consumeManualRefresh(
    warehouseId: string,
    userId: string,
    now: Date = new Date(),
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }> {
    const keyHash = hashRefreshKey(warehouseId, userId);
    const lockKey = deriveRefreshLockKey(keyHash);

    return withTransaction(async (transaction) => {
      await transaction.execute(
        sql`SELECT pg_advisory_xact_lock(${ANALYTICS_REFRESH_LOCK_NAMESPACE | 0}, ${lockKey})`,
      );

      const existing = await transaction.execute<{ retry_after: string }>(sql`
        SELECT
          COALESCE(MAX(GREATEST(1, CEIL(EXTRACT(EPOCH FROM (expires_at - ${now}))))::int), 0)::text AS retry_after
        FROM auth_rate_limits
        WHERE scope = 'analytics_manual_refresh'
          AND key_hash = ${keyHash}
          AND expires_at > ${now}
      `);

      const retryAfter = Number(existing.rows[0]?.retry_after ?? 0);
      if (retryAfter > 0) {
        return { allowed: false, retryAfterSeconds: retryAfter };
      }

      const expiresAt = new Date(now.getTime() + ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS * 1000);
      await transaction.execute(sql`
        INSERT INTO auth_rate_limits (scope, key_hash, window_start, attempt_count, expires_at)
        VALUES ('analytics_manual_refresh', ${keyHash}, ${now}, 1, ${expiresAt})
        ON CONFLICT (scope, key_hash, window_start)
        DO UPDATE SET expires_at = EXCLUDED.expires_at
      `);

      return { allowed: true, retryAfterSeconds: 0 };
    });
  }
}
