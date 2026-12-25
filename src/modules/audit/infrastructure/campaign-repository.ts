import { and, eq, inArray, sql } from "drizzle-orm";
import {
  type CycleCountCampaignBinRecord,
  type CycleCountCampaignRecord,
  cycleCountCampaignBins,
  cycleCountCampaigns,
  type NewCycleCountCampaignBinRecord,
  type NewCycleCountCampaignRecord,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { computeCampaignStatus } from "../domain";

export interface ActiveBinAuditOverlap {
  readonly binId: string;
  readonly existingTaskId: string | null;
  readonly existingAdjustmentId: string | null;
}

export class CampaignRepository {
  async insertCampaignInTx(
    transaction: DatabaseTransaction,
    record: NewCycleCountCampaignRecord,
  ): Promise<CycleCountCampaignRecord> {
    const rows = await transaction.insert(cycleCountCampaigns).values(record).returning();
    if (!rows[0]) {
      throw new Error("Failed to insert cycle_count_campaigns row.");
    }
    return rows[0];
  }

  async insertCampaignBinsInTx(
    transaction: DatabaseTransaction,
    records: readonly NewCycleCountCampaignBinRecord[],
  ): Promise<CycleCountCampaignBinRecord[]> {
    if (records.length === 0) {
      return [];
    }
    return transaction
      .insert(cycleCountCampaignBins)
      .values([...records])
      .returning();
  }

  async lockCampaignInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    campaignId: string,
  ): Promise<CycleCountCampaignRecord | null> {
    const rows = await transaction
      .select()
      .from(cycleCountCampaigns)
      .where(
        and(
          eq(cycleCountCampaigns.warehouseId, warehouseId),
          eq(cycleCountCampaigns.id, campaignId),
        ),
      )
      .for("update")
      .limit(1);
    return rows[0] ?? null;
  }

  async lockCampaignBinInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    campaignId: string,
    campaignBinId: string,
  ): Promise<CycleCountCampaignBinRecord | null> {
    const rows = await transaction
      .select()
      .from(cycleCountCampaignBins)
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.campaignId, campaignId),
          eq(cycleCountCampaignBins.id, campaignBinId),
        ),
      )
      .for("update")
      .limit(1);
    return rows[0] ?? null;
  }

  async listActiveCampaignLinksForBinsInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binIds: readonly string[],
  ): Promise<CycleCountCampaignBinRecord[]> {
    if (binIds.length === 0) {
      return [];
    }
    return transaction
      .select()
      .from(cycleCountCampaignBins)
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          inArray(cycleCountCampaignBins.binId, [...binIds]),
          eq(cycleCountCampaignBins.linkStatus, "active"),
        ),
      )
      .for("update");
  }

  async listActiveCampaignLinksForTaskInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    warehouseTaskId: string,
  ): Promise<CycleCountCampaignBinRecord[]> {
    return transaction
      .select()
      .from(cycleCountCampaignBins)
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.warehouseTaskId, warehouseTaskId),
          eq(cycleCountCampaignBins.linkStatus, "active"),
        ),
      )
      .for("update");
  }

  async listActiveCampaignLinksForAdjustmentInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    adjustmentId: string,
  ): Promise<CycleCountCampaignBinRecord[]> {
    return transaction
      .select()
      .from(cycleCountCampaignBins)
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.discrepancyAdjustmentId, adjustmentId),
          eq(cycleCountCampaignBins.linkStatus, "active"),
        ),
      )
      .for("update");
  }

  async attachTaskLinksToAdjustmentInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    warehouseTaskId: string,
    adjustmentId: string,
    now: Date,
  ): Promise<void> {
    await transaction
      .update(cycleCountCampaignBins)
      .set({
        discrepancyAdjustmentId: adjustmentId,
        updatedAt: now,
      })
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.warehouseTaskId, warehouseTaskId),
          eq(cycleCountCampaignBins.linkStatus, "active"),
        ),
      );
  }

  async advanceAdjustmentLinksToNextRecountInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    adjustmentId: string,
    nextRecountTaskId: string,
    now: Date,
  ): Promise<void> {
    await transaction
      .update(cycleCountCampaignBins)
      .set({
        warehouseTaskId: nextRecountTaskId,
        discrepancyAdjustmentId: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.discrepancyAdjustmentId, adjustmentId),
          eq(cycleCountCampaignBins.linkStatus, "active"),
        ),
      );
  }

  async markCampaignBinCompletedInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    campaignBinId: string,
    now: Date,
  ): Promise<void> {
    await transaction
      .update(cycleCountCampaignBins)
      .set({
        linkStatus: "completed",
        settledAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.id, campaignBinId),
        ),
      );
  }

  async markCampaignBinCancelledOrDetachedInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    campaignBinId: string,
    status: "cancelled" | "detached",
    cancelledByUserId: string,
    now: Date,
  ): Promise<void> {
    await transaction
      .update(cycleCountCampaignBins)
      .set({
        linkStatus: status,
        cancelledByUserId,
        cancelledAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.id, campaignBinId),
        ),
      );
  }

  async countOtherActiveLinksForTaskInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    warehouseTaskId: string,
    excludedCampaignBinId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: sql<number>`count(*)::int` })
      .from(cycleCountCampaignBins)
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.warehouseTaskId, warehouseTaskId),
          eq(cycleCountCampaignBins.linkStatus, "active"),
          sql`${cycleCountCampaignBins.id} <> ${excludedCampaignBinId}`,
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async recomputeCampaignProgressInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    campaignId: string,
    now: Date,
  ): Promise<CycleCountCampaignRecord | null> {
    const locked = await this.lockCampaignInTx(transaction, warehouseId, campaignId);
    if (!locked) {
      return null;
    }

    const counts = await transaction
      .select({
        completedCount: sql<number>`count(*) filter (where ${cycleCountCampaignBins.linkStatus} = 'completed')::int`,
        cancelledCount: sql<number>`count(*) filter (where ${cycleCountCampaignBins.linkStatus} in ('cancelled', 'detached'))::int`,
      })
      .from(cycleCountCampaignBins)
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, warehouseId),
          eq(cycleCountCampaignBins.campaignId, campaignId),
        ),
      );

    const completedBinsCount = Number(counts[0]?.completedCount ?? 0);
    const cancelledBinsCount = Number(counts[0]?.cancelledCount ?? 0);
    const nextStatus = computeCampaignStatus({
      totalBinsCount: locked.totalBinsCount,
      completedBinsCount,
      cancelledBinsCount,
    });

    const rows = await transaction
      .update(cycleCountCampaigns)
      .set({
        completedBinsCount,
        cancelledBinsCount,
        status: nextStatus,
        completedAt: nextStatus === "completed" ? (locked.completedAt ?? now) : null,
        cancelledAt: nextStatus === "cancelled" ? (locked.cancelledAt ?? now) : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(cycleCountCampaigns.warehouseId, warehouseId),
          eq(cycleCountCampaigns.id, campaignId),
        ),
      )
      .returning();

    return rows[0] ?? null;
  }
}
