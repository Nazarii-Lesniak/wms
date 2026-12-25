import { and, eq } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { auditBalanceViewLogs } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";

export class BalanceViewLogRepository {
  async upsertLastViewedAt(
    warehouseId: string,
    userId: string,
    viewedAt: Date = new Date(),
  ): Promise<void> {
    const database = getDatabase();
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
