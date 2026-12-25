import { and, eq, sql } from "drizzle-orm";
import {
  getAdjustmentReasonTotals,
  getDailyExternalFlowBuckets,
  getDeadStockCandidateLots,
  getDispatchedVolumeBySku,
  getEarliestLedgerEntryAt,
  getOverviewStockSummary,
  getStorageBinPositiveStockIds,
  getUserCartItemCount,
} from "@/modules/inventory";
import { getDatabase } from "@/shared/db/client";
import { warehouseMemberships, warehouses } from "@/shared/db/schema/warehouses";
import type {
  AnalyticsWarehouseMembership,
  DashboardRawData,
  OverviewRawData,
} from "../application/ports";
import {
  type AllowedDeadStockDays,
  type AllowedPeriodDays,
  type BaseUomSkuCount,
  startOfCalendarDayInTimezone,
} from "../domain";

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

  async readAvailableBaseUoms(warehouseId: string): Promise<readonly BaseUomSkuCount[]> {
    const db = getDatabase();
    const uomRes = await db.execute<{ base_uom: string; sku_count: string }>(sql`
      SELECT base_uom, COUNT(*)::text AS sku_count
      FROM skus
      WHERE warehouse_id = ${warehouseId} AND is_active = TRUE
      GROUP BY base_uom
      ORDER BY COUNT(*) DESC, base_uom ASC
    `);

    return uomRes.rows.map((row) => ({
      baseUom: row.base_uom,
      activeSkuCount: Number(row.sku_count),
    }));
  }

  async readOverviewData(
    warehouseId: string,
    userId: string,
    timezone: string,
    now: Date,
  ): Promise<OverviewRawData> {
    const db = getDatabase();
    const thirtyDaysAgo = startOfCalendarDayInTimezone(now, timezone, 29);

    const [
      stockSummary,
      storageBinsCountRes,
      cartItemCount,
      taskCountsRes,
      needsTargetBinRes,
      myActiveTaskRes,
      asnCountsRes,
      outboundCountsRes,
      outboundHoldVipRes,
      freezeRes,
      shortageAlertsRes,
      pendingAdjRes,
      auditorTaskRes,
    ] = await Promise.all([
      getOverviewStockSummary(warehouseId),
      db.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::text AS cnt
        FROM bins b
        INNER JOIN zones z ON z.warehouse_id = b.warehouse_id AND z.id = b.zone_id
        WHERE b.warehouse_id = ${warehouseId}
          AND b.is_active = TRUE
          AND z.zone_type = 'storage'
      `),
      getUserCartItemCount(warehouseId, userId),
      db.execute<{ task_type: string; status: string; cnt: string }>(sql`
        SELECT task_type, status, COUNT(*)::text AS cnt
        FROM warehouse_tasks
        WHERE warehouse_id = ${warehouseId}
          AND status IN ('open', 'in_progress', 'bound_pending')
        GROUP BY task_type, status
      `),
      db.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::text AS cnt
        FROM warehouse_tasks
        WHERE warehouse_id = ${warehouseId}
          AND status IN ('open', 'in_progress', 'bound_pending')
          AND needs_target_bin = TRUE
      `),
      db.execute<{ id: string; task_type: string; status: string }>(sql`
        SELECT id, task_type, status
        FROM warehouse_tasks
        WHERE warehouse_id = ${warehouseId}
          AND assigned_to_user_id = ${userId}
          AND status = 'in_progress'
        ORDER BY picked_up_at DESC NULLS LAST, created_at DESC
        LIMIT 1
      `),
      db.execute<{ status: string; cnt: string }>(sql`
        SELECT status, COUNT(*)::text AS cnt
        FROM asns
        WHERE warehouse_id = ${warehouseId}
        GROUP BY status
      `),
      db.execute<{ status: string; cnt: string }>(sql`
        SELECT status, COUNT(*)::text AS cnt
        FROM outbound_orders
        WHERE warehouse_id = ${warehouseId}
        GROUP BY status
      `),
      db.execute<{ on_hold_cnt: string; vip_open_cnt: string }>(sql`
        SELECT
          COUNT(*) FILTER (WHERE hold_kind IS NOT NULL AND status NOT IN ('shipped', 'cancelled'))::text AS on_hold_cnt,
          COUNT(*) FILTER (WHERE is_vip = TRUE AND status NOT IN ('shipped', 'cancelled'))::text AS vip_open_cnt
        FROM outbound_orders
        WHERE warehouse_id = ${warehouseId}
      `),
      db.execute<{
        bin_id: string;
        hold_origin: string;
        reason_code: string;
      }>(sql`
        SELECT
          h.bin_id,
          h.hold_origin,
          h.reason_code
        FROM bin_freeze_holds h
        WHERE h.warehouse_id = ${warehouseId}
          AND h.is_active = TRUE
        ORDER BY h.placed_at DESC
      `),
      db.execute<{
        open_shortage: string;
        open_damaged: string;
        short_shipped_30d: string;
      }>(sql`
        SELECT
          (SELECT COUNT(*)::text FROM outbound_discrepancies
            WHERE warehouse_id = ${warehouseId}
              AND resolution_status = 'open'
              AND discrepancy_kind = 'shortage') AS open_shortage,
          (SELECT COUNT(*)::text FROM outbound_discrepancies
            WHERE warehouse_id = ${warehouseId}
              AND resolution_status = 'open'
              AND discrepancy_kind = 'damaged') AS open_damaged,
          (SELECT COUNT(*)::text FROM outbound_orders
            WHERE warehouse_id = ${warehouseId}
              AND is_short_shipped = TRUE
              AND COALESCE(shipped_at, updated_at) >= ${thirtyDaysAgo}) AS short_shipped_30d
      `),
      db.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::text AS cnt
        FROM discrepancy_adjustments
        WHERE warehouse_id = ${warehouseId}
          AND status = 'pending_review'
      `),
      db.execute<{
        id: string;
        status: string;
        bin_barcode: string | null;
      }>(sql`
        SELECT wt.id, wt.status, b.canonical_address AS bin_barcode
        FROM warehouse_tasks wt
        LEFT JOIN bins b ON b.warehouse_id = wt.warehouse_id AND b.id = wt.source_bin_id
        WHERE wt.warehouse_id = ${warehouseId}
          AND wt.task_type = 'blind_recount'
          AND wt.status IN ('open', 'in_progress')
          AND (wt.status = 'open' OR wt.assigned_to_user_id = ${userId})
      `),
    ]);

    const taskCounts = taskCountsRes.rows.map((row) => ({
      taskType: row.task_type,
      status: row.status,
      count: Number(row.cnt),
    }));

    const asnMap = new Map(asnCountsRes.rows.map((r) => [r.status, Number(r.cnt)]));
    const outboundMap = new Map(outboundCountsRes.rows.map((r) => [r.status, Number(r.cnt)]));

    const frozenBinIds = new Set(freezeRes.rows.map((r) => r.bin_id));
    const manualFreezeCount = freezeRes.rows.filter((r) => r.hold_origin === "manual").length;
    const shortPickFreezeCount = freezeRes.rows.filter(
      (r) => r.hold_origin === "short_pick",
    ).length;
    const cycleCountFreezeCount = freezeRes.rows.filter(
      (r) => r.hold_origin === "cycle_count",
    ).length;

    const shortPickReasonCounts = new Map<string, number>();
    for (const row of freezeRes.rows) {
      if (row.hold_origin === "short_pick") {
        shortPickReasonCounts.set(
          row.reason_code,
          (shortPickReasonCounts.get(row.reason_code) ?? 0) + 1,
        );
      }
    }

    const countTasks = (taskType: string, statuses: readonly string[]): number =>
      taskCounts
        .filter((t) => t.taskType === taskType && statuses.includes(t.status))
        .reduce((sum, t) => sum + t.count, 0);

    const openRecounts = auditorTaskRes.rows.filter((r) => r.status === "open").length;
    const myRecounts = auditorTaskRes.rows.filter((r) => r.status === "in_progress");
    const myActiveTask = myActiveTaskRes.rows[0] ?? null;

    return {
      activeTaskCounts: taskCounts,
      asnProgressCounts: {
        draft: asnMap.get("draft") ?? 0,
        expected: asnMap.get("expected") ?? 0,
        inReceiving: asnMap.get("in_receiving") ?? 0,
        received: asnMap.get("received") ?? 0,
        discrepancy: asnMap.get("discrepancy") ?? 0,
        closed: asnMap.get("closed") ?? 0,
        cancelled: asnMap.get("cancelled") ?? 0,
      },
      outboundProgressCounts: {
        new: outboundMap.get("new") ?? 0,
        allocated: outboundMap.get("allocated") ?? 0,
        inPicking: outboundMap.get("in_picking") ?? 0,
        picked: outboundMap.get("picked") ?? 0,
        checked: outboundMap.get("checked") ?? 0,
        packed: outboundMap.get("packed") ?? 0,
        shipped: outboundMap.get("shipped") ?? 0,
        cancelled: outboundMap.get("cancelled") ?? 0,
        onHoldCount: Number(outboundHoldVipRes.rows[0]?.on_hold_cnt ?? 0),
        vipOpenCount: Number(outboundHoldVipRes.rows[0]?.vip_open_cnt ?? 0),
      },
      stockedActiveSkusCount: stockSummary.stockedActiveSkusCount,
      activeStorageBinCount: Number(storageBinsCountRes.rows[0]?.cnt ?? 0),
      stockedActiveBinsCount: stockSummary.occupiedBinsCount,
      quarantineLotCount: stockSummary.quarantineLotsCount,
      frozenBinsCount: frozenBinIds.size,
      manualFreezeCount,
      shortPickFreezeCount,
      cycleCountFreezeCount,
      shortPickReasons: Array.from(shortPickReasonCounts.entries()).map(([reasonCode, count]) => ({
        reasonCode,
        count,
      })),
      shortageAlerts: {
        openOutboundShortageCount: Number(shortageAlertsRes.rows[0]?.open_shortage ?? 0),
        openOutboundDamagedCount: Number(shortageAlertsRes.rows[0]?.open_damaged ?? 0),
        shortShippedLast30DaysCount: Number(shortageAlertsRes.rows[0]?.short_shipped_30d ?? 0),
      },
      pendingAdjustmentsCount: Number(pendingAdjRes.rows[0]?.cnt ?? 0),
      floorQueues: {
        draftAsns: asnMap.get("draft") ?? 0,
        expectedAsns: asnMap.get("expected") ?? 0,
        inReceivingAsns: asnMap.get("in_receiving") ?? 0,
        discrepancyAsns: asnMap.get("discrepancy") ?? 0,
        newOrders: outboundMap.get("new") ?? 0,
        allocatedOrders: outboundMap.get("allocated") ?? 0,
        unassignedTasks: taskCounts
          .filter((t) => t.status === "open")
          .reduce((sum, t) => sum + t.count, 0),
        openDockTasks: countTasks("putaway", ["open"]),
        openPutawayTasks: countTasks("putaway", ["open"]),
        openPutbackTasks: countTasks("putback", ["open"]),
        openPickTasks: countTasks("pick", ["open"]),
        needsTargetBinCount: Number(needsTargetBinRes.rows[0]?.cnt ?? 0),
        pickedOrdersAwaitingCheck: outboundMap.get("picked") ?? 0,
        checkedOrdersAwaitingPack: outboundMap.get("checked") ?? 0,
        packedOrdersAwaitingLoad: outboundMap.get("packed") ?? 0,
      },
      activeTaskOrCart: {
        hasActiveWork: myActiveTask !== null || cartItemCount > 0,
        activeTaskId: myActiveTask?.id ?? null,
        activeTaskType: myActiveTask?.task_type ?? null,
        activeTaskStatus: myActiveTask?.status ?? null,
        cartItemCount,
      },
      auditorQueues: {
        openBlindRecountCount: openRecounts,
        myInProgressRecountTaskId: myRecounts[0]?.id ?? null,
        myInProgressRecountBinBarcode: myRecounts[0]?.bin_barcode ?? null,
        hasActiveWork: myRecounts.length > 0,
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
    const fromUtc = startOfCalendarDayInTimezone(input.now, input.timezone, input.periodDays - 1);
    const deadStockFromUtc = startOfCalendarDayInTimezone(
      input.now,
      input.timezone,
      input.deadStockDays,
    );

    const [
      availableUoms,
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
      selfApprovalRes,
      selfApprovalCountsRes,
    ] = await Promise.all([
      this.readAvailableBaseUoms(input.warehouseId),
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
      db.execute<{
        total_cnt: string;
        shortage_cnt: string;
        damaged_cnt: string;
      }>(sql`
        SELECT
          COUNT(*)::text AS total_cnt,
          COUNT(*) FILTER (WHERE discrepancy_kind = 'shortage')::text AS shortage_cnt,
          COUNT(*) FILTER (WHERE discrepancy_kind = 'damaged')::text AS damaged_cnt
        FROM outbound_discrepancies
        WHERE warehouse_id = ${input.warehouseId}
          AND created_at >= ${fromUtc}
          AND created_at <= ${input.now}
      `),
      db.execute<{
        total_cnt: string;
        active_cnt: string;
        resolved_cnt: string;
      }>(sql`
        SELECT
          COUNT(*)::text AS total_cnt,
          COUNT(*) FILTER (WHERE is_active = TRUE)::text AS active_cnt,
          COUNT(*) FILTER (WHERE is_active = FALSE)::text AS resolved_cnt
        FROM bin_freeze_holds
        WHERE warehouse_id = ${input.warehouseId}
          AND hold_origin = 'short_pick'
          AND placed_at >= ${fromUtc}
          AND placed_at <= ${input.now}
      `),
      db.execute<{
        completed_cnt: string;
        exact_match_cnt: string;
        unmatched_task_cnt: string;
        pending_cnt: string;
        cancelled_cnt: string;
        rejected_cnt: string;
      }>(sql`
        SELECT
          COUNT(*) FILTER (
            WHERE wt.status = 'completed'
              AND wt.completed_at >= ${fromUtc}
              AND wt.completed_at <= ${input.now}
              AND (da.id IS NULL OR da.status = 'approved')
          )::text AS completed_cnt,
          COUNT(*) FILTER (
            WHERE wt.status = 'completed'
              AND wt.completed_at >= ${fromUtc}
              AND wt.completed_at <= ${input.now}
              AND da.id IS NULL
          )::text AS exact_match_cnt,
          COUNT(*) FILTER (
            WHERE wt.status = 'completed'
              AND wt.completed_at >= ${fromUtc}
              AND wt.completed_at <= ${input.now}
              AND da.status = 'approved'
              AND EXISTS (
                SELECT 1 FROM unmatched_findings uf
                WHERE uf.warehouse_id = wt.warehouse_id
                  AND uf.discrepancy_adjustment_id = da.id
              )
          )::text AS unmatched_task_cnt,
          (SELECT COUNT(*)::text FROM discrepancy_adjustments
            WHERE warehouse_id = ${input.warehouseId}
              AND status = 'pending_review') AS pending_cnt,
          COUNT(*) FILTER (
            WHERE wt.status = 'cancelled'
              AND wt.updated_at >= ${fromUtc}
              AND wt.updated_at <= ${input.now}
          )::text AS cancelled_cnt,
          COUNT(*) FILTER (
            WHERE da.status = 'rejected'
              AND da.resolved_at >= ${fromUtc}
              AND da.resolved_at <= ${input.now}
          )::text AS rejected_cnt
        FROM warehouse_tasks wt
        LEFT JOIN discrepancy_adjustments da
          ON da.warehouse_id = wt.warehouse_id
         AND da.warehouse_task_id = wt.id
        WHERE wt.warehouse_id = ${input.warehouseId}
          AND wt.task_type = 'blind_recount'
      `),
      getAdjustmentReasonTotals(input.warehouseId, {
        baseUom: input.baseUom,
        fromUtc,
        toUtc: input.now,
      }),
      db.execute<{
        adjustment_id: string;
        bin_canonical_address: string;
        self_approval_badge: "sole_supervisor_self_approved" | "sandbox_self_approved";
        self_approval_reason_code: string | null;
        resolved_at: Date;
      }>(sql`
        SELECT
          da.id AS adjustment_id,
          b.canonical_address AS bin_canonical_address,
          da.self_approval_badge,
          da.self_approval_reason_code,
          da.resolved_at
        FROM discrepancy_adjustments da
        INNER JOIN bins b ON b.warehouse_id = da.warehouse_id AND b.id = da.bin_id
        WHERE da.warehouse_id = ${input.warehouseId}
          AND da.status = 'approved'
          AND da.self_approval_badge IS NOT NULL
          AND da.resolved_at >= ${fromUtc}
          AND da.resolved_at <= ${input.now}
        ORDER BY da.resolved_at DESC, da.id DESC
        LIMIT 50
      `),
      db.execute<{
        total_count: string;
        sandbox_count: string;
        sole_supervisor_count: string;
      }>(sql`
        SELECT
          COUNT(*)::text AS total_count,
          COUNT(*) FILTER (WHERE self_approval_badge = 'sandbox_self_approved')::text AS sandbox_count,
          COUNT(*) FILTER (WHERE self_approval_badge = 'sole_supervisor_self_approved')::text AS sole_supervisor_count
        FROM discrepancy_adjustments
        WHERE warehouse_id = ${input.warehouseId}
          AND status = 'approved'
          AND self_approval_badge IS NOT NULL
          AND resolved_at >= ${fromUtc}
          AND resolved_at <= ${input.now}
      `),
    ]);

    const positiveSet = new Set(positiveBinIds);
    const storageZones = zonesRes.rows.map((z) => {
      const binIds = z.bin_ids ?? [];
      const occupiedStorageBinCount = binIds.filter((id) => positiveSet.has(id)).length;
      return {
        zoneId: z.zone_id,
        zoneCode: z.zone_code,
        zoneDisplayName: z.zone_name,
        activeStorageBinCount: Number(z.active_bins_count),
        occupiedStorageBinCount,
        softFrozenBinCount: Number(z.frozen_bins_count),
      };
    });

    const activeSkuCountInSelectedUom =
      availableUoms.find((u) => u.baseUom === input.baseUom)?.activeSkuCount ?? 0;

    const selfApprovalRecords = selfApprovalRes.rows.map((row) => ({
      adjustmentId: row.adjustment_id,
      binCanonicalAddress: row.bin_canonical_address,
      selfApprovalBadge: row.self_approval_badge,
      selfApprovalReasonCode: row.self_approval_reason_code,
      resolvedAt: new Date(row.resolved_at).toISOString(),
      reviewPath: `/audit/adjustments/${row.adjustment_id}`,
    }));
    const totalSelfApprovedCount = Number(selfApprovalCountsRes.rows[0]?.total_count ?? 0);
    const sandboxSelfApprovedCount = Number(selfApprovalCountsRes.rows[0]?.sandbox_count ?? 0);
    const soleSupervisorSelfApprovedCount = Number(
      selfApprovalCountsRes.rows[0]?.sole_supervisor_count ?? 0,
    );

    return {
      availableUoms,
      earliestRecordAt: earliestLedger ?? warehouseCreatedRes[0]?.createdAt ?? input.now,
      storageZones,
      dispatchedBySku,
      zeroVolumeActiveSkusCount: Math.max(0, activeSkuCountInSelectedUom - dispatchedBySku.length),
      deadStockCandidates,
      dailyFlowBuckets,
      exceptions: {
        checkerDiscrepancyLineCount: Number(checkerDiscRes.rows[0]?.total_cnt ?? 0),
        checkerShortageLineCount: Number(checkerDiscRes.rows[0]?.shortage_cnt ?? 0),
        checkerDamagedLineCount: Number(checkerDiscRes.rows[0]?.damaged_cnt ?? 0),
        distinctShortPickFreezeHoldCount: Number(shortPickFreezeRes.rows[0]?.total_cnt ?? 0),
        activeShortPickFreezeHoldCount: Number(shortPickFreezeRes.rows[0]?.active_cnt ?? 0),
        resolvedShortPickFreezeHoldCount: Number(shortPickFreezeRes.rows[0]?.resolved_cnt ?? 0),
      },
      cycleCountStats: {
        completedTaskCount: Number(cycleStatsRes.rows[0]?.completed_cnt ?? 0),
        exactMatchTaskCount: Number(cycleStatsRes.rows[0]?.exact_match_cnt ?? 0),
        unmatchedFindingTaskCount: Number(cycleStatsRes.rows[0]?.unmatched_task_cnt ?? 0),
        pendingReviewCount: Number(cycleStatsRes.rows[0]?.pending_cnt ?? 0),
        excludedCancelledTaskCount: Number(cycleStatsRes.rows[0]?.cancelled_cnt ?? 0),
        excludedRejectedAttemptCount: Number(cycleStatsRes.rows[0]?.rejected_cnt ?? 0),
      },
      adjustmentTotals,
      selfApprovals: {
        totalSelfApprovedCount,
        sandboxSelfApprovedCount,
        soleSupervisorSelfApprovedCount,
        records: selfApprovalRecords,
      },
    };
  }
}
