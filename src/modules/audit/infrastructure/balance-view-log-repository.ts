import { and, eq, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { auditBalanceViewLogs } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";

export class BalanceViewLogRepository {
  async upsertLastViewedAt(
    warehouseId: string,
    userId: string,
    viewedAt: Date = new Date(),
    options?: { readonly minIntervalMinutes?: number },
  ): Promise<void> {
    const database = getDatabase();
    const minIntervalMinutes = options?.minIntervalMinutes;
    await database
      .insert(auditBalanceViewLogs)
      .values({
        warehouseId,
        userId,
        lastViewedAt: viewedAt,
      })
      .onConflictDoUpdate({
        target: [auditBalanceViewLogs.warehouseId, auditBalanceViewLogs.userId],
        set: {
          lastViewedAt: viewedAt,
        },
        ...(minIntervalMinutes !== undefined && minIntervalMinutes > 0
          ? {
              setWhere: sql`${auditBalanceViewLogs.lastViewedAt} < EXCLUDED.last_viewed_at - (${minIntervalMinutes} * INTERVAL '1 minute')`,
            }
          : {}),
      });
  }

  async findLastViewedAtInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    userId: string,
  ): Promise<Date | null> {
    const rows = await transaction
      .select({ lastViewedAt: auditBalanceViewLogs.lastViewedAt })
      .from(auditBalanceViewLogs)
      .where(
        and(
          eq(auditBalanceViewLogs.warehouseId, warehouseId),
          eq(auditBalanceViewLogs.userId, userId),
        ),
      )
      .limit(1);
    return rows[0]?.lastViewedAt ?? null;
  }
}
