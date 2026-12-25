import { and, eq, sql } from "drizzle-orm";
import {
  getAdjustmentReasonTotals,
  getDailyExternalFlowBuckets,
  getDeadStockCandidateLots,
  getDispatchedVolumeBySku,
  getEarliestLedgerEntryAt,
  getOverviewStockSummary,
  getStorageBinPositiveStockIds,
} from "@/modules/inventory";
import { getDatabase } from "@/shared/db/client";
import { warehouseMemberships, warehouses } from "@/shared/db/schema/warehouses";
import type {
  AnalyticsWarehouseMembership,
  DashboardRawData,
  OverviewRawData,
} from "../application/ports";
import type { AllowedDeadStockDays, AllowedPeriodDays } from "../domain";

export class AnalyticsReadRepository {
  async findMembership(
    warehouseId: string,
    userId: string,
  ): Promise<AnalyticsWarehouseMembership | null> {
    const db = getDatabase();
    const rows = await db
      .select({
        warehouseId: warehouses.id,
        userId: warehouseMemberships.userId,
        activeRole: warehouseMemberships.activeRole,
        isOwner: warehouseMemberships.isOwner,
        isSandbox: warehouses.isSandbox,
        timezone: warehouses.timezone,
        sandboxSeededAt: warehouses.sandboxSeededAt,
        createdAt: warehouses.createdAt,
      })
      .from(warehouseMemberships)
      .innerJoin(warehouses, eq(warehouses.id, warehouseMemberships.warehouseId))
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.userId, userId),
        ),
      )
      .limit(1);

    return rows[0] ?? null;
  }

  async readOverviewData(warehouseId: string, userId: string): Promise<OverviewRawData> {
    const db = getDatabase();
    const [
      stockSummary,
      taskCountsRes,
      asnCountsRes,
      outboundCountsRes,
      freezeRes,
      pendingAdjRes,
      auditorTaskRes,
    ] = await Promise.all([
      getOverviewStockSummary(warehouseId),
      db.execute<{ task_type: string; status: string; cnt: string }>(sql`
        SELECT task_type, status, COUNT(*)::text AS cnt
        FROM warehouse_tasks
        WHERE warehouse_id = ${warehouseId}
          AND status IN ('queued', 'in_progress')
        GROUP BY task_type, status
      `),
      db.execute<{ status: string; cnt: string }>(sql`
        SELECT status, COUNT(*)::text AS cnt
        FROM asns
        WHERE warehouse_id = ${warehouseId}
          AND status NOT IN ('closed', 'cancelled')
        GROUP BY status
      `),
      db.execute<{ status: string; cnt: string }>(sql`
        SELECT status, COUNT(*)::text AS cnt
        FROM outbound_orders
        WHERE warehouse_id = ${warehouseId}
          AND status NOT IN ('shipped', 'cancelled')
        GROUP BY status
      `),
      db.execute<{
        bin_id: string;
        canonical_address: string;
        hold_origin: string;
        reason_code: string;
      }>(sql`
        SELECT
          h.bin_id,
          b.canonical_address,
          h.hold_origin,
          h.reason_code
        FROM bin_freeze_holds h
        INNER JOIN bins b ON b.warehouse_id = h.warehouse_id AND b.id = h.bin_id
        WHERE h.warehouse_id = ${warehouseId}
          AND h.released_at IS NULL
        ORDER BY h.placed_at DESC
      `),
      db.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::text AS cnt
        FROM discrepancy_adjustments
        WHERE warehouse_id = ${warehouseId}
          AND status = 'pending_review'
      `),
      db.execute<{ id: string; status: string }>(sql`
        SELECT id, status
        FROM warehouse_tasks
        WHERE warehouse_id = ${warehouseId}
          AND task_type = 'blind_recount'
          AND status IN ('queued', 'in_progress')
          AND (status = 'queued' OR assigned_to_user_id = ${userId})
      `),
    ]);

    const taskCounts = taskCountsRes.rows.map((row) => ({
      taskType: row.task_type,
      status: row.status,
      count: Number(row.cnt),
    }));
    const asnCounts = asnCountsRes.rows.map((row) => ({
      status: row.status,
      count: Number(row.cnt),
    }));
    const outboundCounts = outboundCountsRes.rows.map((row) => ({
      status: row.status,
      count: Number(row.cnt),
    }));

    const frozenBinIds = new Set(freezeRes.rows.map((r) => r.bin_id));
    const shortPickFreezeCount = freezeRes.rows.filter(
      (r) => r.hold_origin === "short_pick",
    ).length;

    const countBy = (
      items: readonly { readonly status: string; readonly count: number }[],
      statuses: readonly string[],
    ): number =>
      items
        .filter((item) => statuses.includes(item.status))
        .reduce((sum, item) => sum + item.count, 0);

    const countTasks = (taskType: string, statuses: readonly string[]): number =>
      taskCounts
        .filter((t) => t.taskType === taskType && statuses.includes(t.status))
        .reduce((sum, t) => sum + t.count, 0);

    const queuedRecounts = auditorTaskRes.rows.filter((r) => r.status === "queued").length;
    const myRecounts = auditorTaskRes.rows.filter((r) => r.status === "in_progress");

    return {
      activeTaskCounts: taskCounts,
      asnProgressCounts: asnCounts,
      outboundProgressCounts: outboundCounts,
      stockedActiveSkusCount: stockSummary.stockedActiveSkusCount,
      stockedActiveBinsCount: stockSummary.occupiedBinsCount,
      frozenBinsCount: frozenBinIds.size,
      shortPickFreezeCount,
      frozenBinReasons: freezeRes.rows.map((r) => ({
        binId: r.bin_id,
        canonicalAddress: r.canonical_address,
        holdOrigin: r.hold_origin,
        reason: r.reason_code,
      })),
      outboundShortageAlertsCount: shortPickFreezeCount,
      pendingAdjustmentsCount: Number(pendingAdjRes.rows[0]?.cnt ?? 0),
      floorQueues: {
        draftExpectedDiscrepancyAsns: countBy(asnCounts, ["draft", "expected", "discrepancy"]),
        newAllocatedOrders: countBy(outboundCounts, ["new", "allocated"]),
        unassignedTasks: taskCounts
          .filter((t) => t.status === "queued")
          .reduce((sum, t) => sum + t.count, 0),
        expectedInReceivingAsns: countBy(asnCounts, ["expected", "in_receiving"]),
        dockTasks: countTasks("putaway", ["queued", "in_progress"]),
        openPutawayTasks: countTasks("putaway", ["queued", "in_progress"]),
        openPutbackTasks: countTasks("putback", ["queued", "in_progress"]),
        openPickTasks: countTasks("pick", ["queued", "in_progress"]),
        needsTargetBinCount: 0,
        pickedOrdersAwaitingCheck: countBy(outboundCounts, ["picked"]),
        checkedOrdersAwaitingPack: countBy(outboundCounts, ["checked"]),
        packedOrdersAwaitingLoad: countBy(outboundCounts, ["packed"]),
      },
      activeTaskOrCart: {
        hasActiveWork: myRecounts.length > 0,
        taskId: myRecounts[0]?.id ?? null,
        taskType: myRecounts[0] ? "blind_recount" : null,
        status: myRecounts[0]?.status ?? null,
        cartItemCount: 0,
      },
      auditorQueues: {
        queuedCount: queuedRecounts,
        inProgressByMeCount: myRecounts.length,
        activeRecountTaskId: myRecounts[0]?.id ?? null,
      },
    };
  }

  async readDashboardData(input: {
    readonly warehouseId: string;
    readonly timezone: string;
    readonly periodDays: AllowedPeriodDays;
    readonly deadStockDays: AllowedDeadStockDays;
    readonly baseUom: string;
    readonly now: Date;
  }): Promise<DashboardRawData> {
    const db = getDatabase();
    const fromUtc = new Date(input.now.getTime() - input.periodDays * 86_400_000);
    const deadStockFromUtc = new Date(input.now.getTime() - input.deadStockDays * 86_400_000);

    const [
      uomRes,
      earliestLedger,
      warehouseCreatedRes,
      zonesRes,
      positiveBinIds,
      dispatchedBySku,
      deadStockCandidates,
      dailyFlowBuckets,
      checkerDiscRes,
      shortPickFreezeRes,
      cycleStatsRes,
      adjustmentTotals,
    ] = await Promise.all([
      db.execute<{ base_uom: string; cnt: string }>(sql`
        SELECT base_uom, COUNT(*)::text AS cnt
        FROM skus
        WHERE warehouse_id = ${input.warehouseId} AND is_active = TRUE
        GROUP BY base_uom
      `),
      getEarliestLedgerEntryAt(input.warehouseId),
      db
        .select({ createdAt: warehouses.createdAt })
        .from(warehouses)
        .where(eq(warehouses.id, input.warehouseId))
        .limit(1),
      db.execute<{
        zone_id: string;
        zone_code: string;
        zone_name: string;
        active_bins_count: string;
        frozen_bins_count: string;
        bin_ids: string[] | null;
      }>(sql`
        SELECT
          z.id AS zone_id,
          z.code AS zone_code,
          z.display_name AS zone_name,
          COUNT(b.id) FILTER (WHERE b.is_active = TRUE)::text AS active_bins_count,
          COUNT(b.id) FILTER (WHERE b.is_active = TRUE AND b.is_frozen = TRUE)::text AS frozen_bins_count,
          ARRAY_AGG(b.id) FILTER (WHERE b.is_active = TRUE) AS bin_ids
        FROM zones z
        LEFT JOIN bins b ON b.warehouse_id = z.warehouse_id AND b.zone_id = z.id
        WHERE z.warehouse_id = ${input.warehouseId}
          AND z.zone_type = 'storage'
        GROUP BY z.id, z.code, z.display_name
        ORDER BY z.code ASC
      `),
      getStorageBinPositiveStockIds(input.warehouseId),
      getDispatchedVolumeBySku(input.warehouseId, {
        baseUom: input.baseUom,
        fromUtc,
        toUtc: input.now,
      }),
      getDeadStockCandidateLots(input.warehouseId, {
        thresholdFromUtc: deadStockFromUtc,
        thresholdToUtc: input.now,
      }),
      getDailyExternalFlowBuckets(input.warehouseId, {
        baseUom: input.baseUom,
        timezone: input.timezone,
        fromUtc,
        toUtc: input.now,
      }),
      db.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::text AS cnt
        FROM outbound_discrepancies
        WHERE warehouse_id = ${input.warehouseId}
          AND created_at >= ${fromUtc}
          AND created_at <= ${input.now}
      `),
      db.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::text AS cnt
        FROM bin_freeze_holds
        WHERE warehouse_id = ${input.warehouseId}
          AND hold_origin = 'short_pick'
          AND placed_at >= ${fromUtc}
          AND placed_at <= ${input.now}
      `),
      db.execute<{
        completed_cnt: string;
        accurate_cnt: string;
        pending_cnt: string;
      }>(sql`
        SELECT
          COUNT(*) FILTER (WHERE status IN ('approved', 'no_discrepancy'))::text AS completed_cnt,
          COUNT(*) FILTER (WHERE status = 'no_discrepancy')::text AS accurate_cnt,
          COUNT(*) FILTER (WHERE status = 'pending_review')::text AS pending_cnt
        FROM discrepancy_adjustments
        WHERE warehouse_id = ${input.warehouseId}
          AND created_at >= ${fromUtc}
          AND created_at <= ${input.now}
      `),
      getAdjustmentReasonTotals(input.warehouseId, {
        baseUom: input.baseUom,
        fromUtc,
        toUtc: input.now,
      }),
    ]);

    const positiveSet = new Set(positiveBinIds);
    const storageZones = zonesRes.rows.map((z) => {
      const binIds = z.bin_ids ?? [];
      const occupiedBinsCount = binIds.filter((id) => positiveSet.has(id)).length;
      return {
        zoneId: z.zone_id,
        zoneCode: z.zone_code,
        zoneName: z.zone_name,
        activeBinsCount: Number(z.active_bins_count),
        occupiedBinsCount,
        frozenBinsCount: Number(z.frozen_bins_count),
      };
    });

    const availableUoms = uomRes.rows.map((r) => ({
      baseUom: r.base_uom,
      activeSkuCount: Number(r.cnt),
    }));
    const activeSkuCountInSelectedUom =
      availableUoms.find((u) => u.baseUom === input.baseUom)?.activeSkuCount ?? 0;

    return {
      availableUoms,
      earliestRecordAt: earliestLedger ?? warehouseCreatedRes[0]?.createdAt ?? input.now,
      storageZones,
      dispatchedBySku,
      zeroVolumeActiveSkusCount: Math.max(0, activeSkuCountInSelectedUom - dispatchedBySku.length),
      deadStockCandidates,
      dailyFlowBuckets,
      checkerDiscrepancyLinesCount: Number(checkerDiscRes.rows[0]?.cnt ?? 0),
      distinctShortPickFreezeCount: Number(shortPickFreezeRes.rows[0]?.cnt ?? 0),
      cycleCountStats: {
        completedTasksCount: Number(cycleStatsRes.rows[0]?.completed_cnt ?? 0),
        accurateTasksCount: Number(cycleStatsRes.rows[0]?.accurate_cnt ?? 0),
        pendingReviewCount: Number(cycleStatsRes.rows[0]?.pending_cnt ?? 0),
        selfApprovedCount: 0,
      },
      adjustmentTotals,
    };
  }
}
