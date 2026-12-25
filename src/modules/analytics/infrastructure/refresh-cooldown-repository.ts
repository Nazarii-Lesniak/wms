import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS } from "../domain";

function hashRefreshKey(warehouseId: string, userId: string): string {
  return createHash("sha256").update(`analytics_refresh:${warehouseId}:${userId}`).digest("hex");
}

export class AnalyticsRefreshCooldownRepository {
  async consumeManualRefresh(
    warehouseId: string,
    userId: string,
    now: Date = new Date(),
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }> {
    const db = getDatabase();
    const keyHash = hashRefreshKey(warehouseId, userId);

    const existing = await db.execute<{ retry_after: string }>(sql`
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
    await db.execute(sql`
      INSERT INTO auth_rate_limits (scope, key_hash, window_start, attempt_count, expires_at)
      VALUES ('analytics_manual_refresh', ${keyHash}, ${now}, 1, ${expiresAt})
      ON CONFLICT (scope, key_hash, window_start)
      DO UPDATE SET expires_at = EXCLUDED.expires_at
    `);

    return { allowed: true, retryAfterSeconds: 0 };
  }
}
