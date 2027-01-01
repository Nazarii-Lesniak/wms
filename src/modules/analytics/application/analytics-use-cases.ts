import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS,
  type AnalyticalDashboardResponse,
  type AuditorOverviewResponse,
  analyticsManagementRoleRequiredError,
  analyticsRefreshCooldownActiveError,
  analyticsScanCodeEmptyError,
  analyticsScanRoleNotAllowedError,
  analyticsScanTargetNotFoundError,
  buildContinuousDailyFlowSeries,
  computeAbcClassification,
  computeCycleCountAccuracy,
  computeHistorySpanDays,
  computeZoneFillRates,
  diffCalendarDays,
  type FloorOverviewResponse,
  formatUtcCalendarDay,
  type ManagementOverviewResponse,
  type NavigationShortcut,
  type OperationalOverviewResponse,
  type OverviewPollingConfig,
  type OverviewScanResponse,
  type OverviewScanStage,
  parseDashboardFilters,
  pickDefaultBaseUom,
  splitDeadStockLots,
  summarizeShrinkageAndSurplus,
} from "../domain";
import type { AnalyticsPorts, OverviewRawData } from "./ports";

const SANDBOX_AGE_NUDGE_THRESHOLD_DAYS = 14;

const OVERVIEW_POLLING_CONFIG: OverviewPollingConfig = {
  enabled: true,
  intervalMs: 9000,
  idleTimeoutMs: 90000,
};

export interface AnalyticalDashboardQueryInput {
  readonly periodDays?: unknown;
  readonly deadStockDays?: unknown;
  readonly baseUom?: unknown;
  readonly refresh?: boolean;
}

function buildManagementQuickActions(
  activeRole: "warehouse_manager" | "system_administrator",
  warehouseId: string,
): readonly NavigationShortcut[] {
  if (activeRole === "warehouse_manager") {
    return [
      { key: "review_adjustments", href: `/w/${warehouseId}/audit?tab=adjustments` },
      { key: "launch_cycle_count", href: `/w/${warehouseId}/audit?tab=campaigns` },
      { key: "manage_freeze_holds", href: `/w/${warehouseId}/topology` },
      { key: "open_analytical_dashboard", href: `/w/${warehouseId}/analytics` },
    ];
  }
  return [
    { key: "manage_staff", href: `/w/${warehouseId}/staff` },
    { key: "warehouse_settings", href: `/w/${warehouseId}/settings` },
    { key: "open_analytical_dashboard", href: `/w/${warehouseId}/analytics` },
  ];
}

function buildFloorQueueAndShortcuts(
  role: FloorOverviewResponse["activeRole"],
  warehouseId: string,
  raw: OverviewRawData["floorQueues"],
  hasActiveWork: boolean,
): {
  readonly roleQueue: FloorOverviewResponse["roleQueue"];
  readonly shortcuts: readonly NavigationShortcut[];
} {
  const activeShortcut: readonly NavigationShortcut[] = hasActiveWork
    ? [{ key: "resume_active_task", href: `/w/${warehouseId}/tasks` }]
    : [];

  switch (role) {
    case "wms_operator":
      return {
        roleQueue: {
          queueRole: "wms_operator",
          draftAsnCount: raw.draftAsns,
          expectedAsnCount: raw.expectedAsns,
          discrepancyAsnCount: raw.discrepancyAsns,
          newOrderCount: raw.newOrders,
          allocatedOrderCount: raw.allocatedOrders,
          unassignedTaskCount: raw.unassignedTasks,
        },
        shortcuts: [
          ...activeShortcut,
          { key: "inbound_asns", href: `/w/${warehouseId}/inbound` },
          { key: "outbound_orders", href: `/w/${warehouseId}/outbound` },
          { key: "open_tasks_queue", href: `/w/${warehouseId}/tasks` },
        ],
      };
    case "receiver":
      return {
        roleQueue: {
          queueRole: "receiver",
          expectedAsnCount: raw.expectedAsns,
          inReceivingAsnCount: raw.inReceivingAsns,
          openDockTaskCount: raw.openDockTasks,
        },
        shortcuts: [
          ...activeShortcut,
          { key: "receiving_asns", href: `/w/${warehouseId}/inbound` },
        ],
      };
    case "picker":
      return {
        roleQueue: {
          queueRole: "picker",
          openPutawayTaskCount: raw.openPutawayTasks,
          openPutbackTaskCount: raw.openPutbackTasks,
          openPickTaskCount: raw.openPickTasks,
          needsTargetBinCount: raw.needsTargetBinCount,
        },
        shortcuts: [
          ...activeShortcut,
          { key: "open_tasks_queue", href: `/w/${warehouseId}/tasks` },
          { key: "picking_queue", href: `/w/${warehouseId}/outbound` },
        ],
      };
    case "checker":
      return {
        roleQueue: {
          queueRole: "checker",
          pickedOrderCount: raw.pickedOrdersAwaitingCheck,
          completedTodayCount: raw.checkerCompletedTodayCount,
          nextOrders: raw.nextPickedOrders.slice(0, 5),
        },
        shortcuts: [...activeShortcut, { key: "check_orders", href: `/w/${warehouseId}/outbound` }],
      };
    case "packer":
      return {
        roleQueue: {
          queueRole: "packer",
          checkedOrderCount: raw.checkedOrdersAwaitingPack,
          completedTodayCount: raw.packerCompletedTodayCount,
          nextOrders: raw.nextCheckedOrders.slice(0, 5),
        },
        shortcuts: [...activeShortcut, { key: "pack_orders", href: `/w/${warehouseId}/outbound` }],
      };
    case "loader":
      return {
        roleQueue: {
          queueRole: "loader",
          packedOrderCount: raw.packedOrdersAwaitingLoad,
          completedTodayCount: raw.loaderCompletedTodayCount,
          nextOrders: raw.nextPackedOrders.slice(0, 5),
        },
        shortcuts: [...activeShortcut, { key: "load_orders", href: `/w/${warehouseId}/outbound` }],
      };
  }
}

export function createAnalyticsUseCases(ports: AnalyticsPorts) {
  return {
    async getOperationalOverview(
      warehouseId: string,
      userId: string,
    ): Promise<Result<OperationalOverviewResponse, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const membership = await ports.findMembership(warehouseId, userId);
      if (!membership) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const now = ports.now();
      const raw = await ports.readOverviewData(warehouseId, userId, now);

      if (membership.activeRole === "inventory_auditor") {
        const response: AuditorOverviewResponse = {
          viewKind: "auditor",
          warehouseId,
          activeRole: "inventory_auditor",
          isSandbox: membership.isSandbox,
          generatedAt: now.toISOString(),
          polling: OVERVIEW_POLLING_CONFIG,
          recountQueue: {
            openBlindRecountCount: raw.auditorQueues.openBlindRecountCount,
            myInProgressRecountTaskId: raw.auditorQueues.myInProgressRecountTaskId,
            myInProgressRecountBinBarcode: raw.auditorQueues.myInProgressRecountBinBarcode,
            hasActiveWork: raw.auditorQueues.hasActiveWork,
            assignedBins: raw.auditorQueues.assignedBins.slice(0, 5),
          },
          shortcuts: [{ key: "open_recount_queue", href: `/w/${warehouseId}/audit?tab=recounts` }],
        };
        return ok(response);
      }

      if (
        membership.activeRole === "warehouse_manager" ||
        membership.activeRole === "system_administrator"
      ) {
        await ports.recordManagementBalanceView({
          warehouseId,
          userId,
          activeRole: membership.activeRole,
        });

        const referenceDate = membership.sandboxSeededAt ?? membership.createdAt;
        const sandboxAgeDays = membership.isSandbox
          ? Math.max(
              0,
              diffCalendarDays(formatUtcCalendarDay(referenceDate), formatUtcCalendarDay(now)),
            )
          : null;

        const totalOpenCount = raw.activeTaskCounts
          .filter((item) => item.status === "open")
          .reduce((sum, item) => sum + item.count, 0);
        const totalInProgressCount = raw.activeTaskCounts
          .filter((item) => item.status === "in_progress")
          .reduce((sum, item) => sum + item.count, 0);
        const totalBoundPendingCount = raw.activeTaskCounts
          .filter((item) => item.status === "bound_pending")
          .reduce((sum, item) => sum + item.count, 0);

        const showSandboxAgeNudge =
          membership.isSandbox &&
          membership.isOwner &&
          sandboxAgeDays !== null &&
          sandboxAgeDays > SANDBOX_AGE_NUDGE_THRESHOLD_DAYS;

        const response: ManagementOverviewResponse = {
          viewKind: "management",
          warehouseId,
          activeRole: membership.activeRole,
          isSandbox: membership.isSandbox,
          isOwner: membership.isOwner,
          generatedAt: now.toISOString(),
          polling: OVERVIEW_POLLING_CONFIG,
          shiftActivity: raw.shiftActivity,
          taskCounts: {
            byTypeAndStatus: raw.activeTaskCounts,
            totalOpenCount,
            totalInProgressCount,
            totalBoundPendingCount,
          },
          documentProgress: {
            asns: raw.asnProgressCounts,
            outboundOrders: raw.outboundProgressCounts,
          },
          stockSummary: {
            stockedActiveSkuCount: raw.stockedActiveSkusCount,
            activeStorageBinCount: raw.activeStorageBinCount,
            occupiedStorageBinCount: raw.stockedActiveBinsCount,
            quarantineLotCount: raw.quarantineLotCount,
          },
          frozenBins: {
            totalFrozenCount: raw.frozenBinsCount,
            byOrigin: {
              manual: raw.manualFreezeCount,
              shortPick: raw.shortPickFreezeCount,
              cycleCount: raw.cycleCountFreezeCount,
            },
            shortPickReasons: raw.shortPickReasons,
          },
          shortageAlerts: raw.shortageAlerts,
          pendingDiscrepancyAdjustmentCount: raw.pendingAdjustmentsCount,
          sandboxAgeNotice: showSandboxAgeNudge
            ? {
                sandboxSeededAt: membership.sandboxSeededAt?.toISOString() ?? null,
                ageDays: sandboxAgeDays,
                thresholdDays: SANDBOX_AGE_NUDGE_THRESHOLD_DAYS,
                canReset: true,
              }
            : null,
          quickActions: buildManagementQuickActions(membership.activeRole, warehouseId),
        };
        return ok(response);
      }

      const floorRole = membership.activeRole as FloorOverviewResponse["activeRole"];
      const { roleQueue, shortcuts } = buildFloorQueueAndShortcuts(
        floorRole,
        warehouseId,
        raw.floorQueues,
        raw.activeTaskOrCart.hasActiveWork,
      );

      const response: FloorOverviewResponse = {
        viewKind: "floor",
        warehouseId,
        activeRole: floorRole,
        isSandbox: membership.isSandbox,
        generatedAt: now.toISOString(),
        polling: OVERVIEW_POLLING_CONFIG,
        roleQueue,
        activeWork: raw.activeTaskOrCart,
        shortcuts,
      };
      return ok(response);
    },

    async resolveOverviewScanTarget(
      warehouseId: string,
      userId: string,
      rawCode: unknown,
    ): Promise<Result<OverviewScanResponse, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const code = typeof rawCode === "string" ? rawCode.trim() : "";
      if (code.length === 0 || code.length > 64) {
        return err(analyticsScanCodeEmptyError());
      }

      const membership = await ports.findMembership(warehouseId, userId);
      if (!membership) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      if (
        membership.activeRole !== "checker" &&
        membership.activeRole !== "packer" &&
        membership.activeRole !== "loader"
      ) {
        return err(analyticsScanRoleNotAllowedError());
      }

      const matched = await ports.findOverviewScanTarget({
        warehouseId,
        role: membership.activeRole,
        code,
      });

      if (!matched) {
        return err(analyticsScanTargetNotFoundError());
      }

      const targetStage: OverviewScanStage =
        membership.activeRole === "checker"
          ? "verify"
          : membership.activeRole === "packer"
            ? "pack"
            : "ship";

      return ok({
        matched: true,
        orderId: matched.orderId,
        orderNumber: matched.orderNumber,
        targetStage,
        redirectPath: `/w/${warehouseId}/outbound/${matched.orderId}/${targetStage}`,
      });
    },

    async getAnalyticalDashboard(
      warehouseId: string,
      userId: string,
      query: AnalyticalDashboardQueryInput,
    ): Promise<Result<AnalyticalDashboardResponse, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const membership = await ports.findMembership(warehouseId, userId);
      if (!membership) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      if (
        membership.activeRole !== "warehouse_manager" &&
        membership.activeRole !== "system_administrator"
      ) {
        return err(analyticsManagementRoleRequiredError());
      }

      const now = ports.now();

      // Lightweight Base UoM lookup before filter validation and cooldown consumption.
      const availableBaseUoms = await ports.readAvailableBaseUoms(warehouseId);
      const availableUomNames = availableBaseUoms.map((item) => item.baseUom);
      const defaultUom = pickDefaultBaseUom(availableBaseUoms);
      const parsedFilters = parseDashboardFilters({
        periodDays: query.periodDays,
        deadStockDays: query.deadStockDays,
        baseUom: query.baseUom ?? defaultUom,
        availableUoms: availableUomNames,
      });
      if (!parsedFilters.ok) {
        return parsedFilters;
      }

      if (query.refresh) {
        const cooldown = await ports.consumeManualRefreshCooldown(warehouseId, userId, now);
        if (!cooldown.allowed) {
          return err(analyticsRefreshCooldownActiveError(cooldown.retryAfterSeconds));
        }
      }

      const filters = parsedFilters.value;
      const data = await ports.readDashboardData({
        warehouseId,
        periodDays: filters.periodDays,
        deadStockDays: filters.deadStockDays,
        baseUom: filters.baseUom,
        now,
      });

      await ports.recordManagementBalanceView({
        warehouseId,
        userId,
        activeRole: membership.activeRole,
      });

      const zones = computeZoneFillRates(data.storageZones);
      const totalActiveStorageBinCount = zones.reduce((sum, z) => sum + z.activeStorageBinCount, 0);
      const totalOccupiedStorageBinCount = zones.reduce(
        (sum, z) => sum + z.occupiedStorageBinCount,
        0,
      );
      const totalSoftFrozenBinCount = zones.reduce((sum, z) => sum + z.softFrozenBinCount, 0);
      const totalFillRatePercent =
        totalActiveStorageBinCount === 0
          ? null
          : Math.round((totalOccupiedStorageBinCount / totalActiveStorageBinCount) * 1000) / 10;

      const history = computeHistorySpanDays(
        data.earliestRecordAt,
        filters.periodDays,
        filters.deadStockDays,
        now,
      );

      const selectedBaseUom = availableBaseUoms.length > 0 ? filters.baseUom : null;
      const abcClassification = computeAbcClassification(
        data.dispatchedBySku.map((item) => ({
          skuId: item.skuId,
          skuCode: item.skuCode,
          skuName: item.skuName,
          dispatchedQuantity: item.shippedQuantity,
        })),
        data.zeroVolumeActiveSkusCount,
        selectedBaseUom,
      );
      const deadStock = splitDeadStockLots(data.deadStockCandidates, filters.deadStockDays, now);
      const flowTrends = buildContinuousDailyFlowSeries(
        filters.periodDays,
        now,
        data.dailyFlowBuckets,
        selectedBaseUom,
      );
      const cycleCountAccuracy = computeCycleCountAccuracy(data.cycleCountStats);
      const shrinkageAndSurplus = summarizeShrinkageAndSurplus(
        data.adjustmentTotals,
        selectedBaseUom,
      );

      return ok({
        warehouseId,
        generatedAt: now.toISOString(),
        polling: { enabled: false },
        filters: {
          periodDays: filters.periodDays,
          deadStockDays: filters.deadStockDays,
          selectedBaseUom,
          availableBaseUoms:
            availableBaseUoms.length > 0
              ? availableBaseUoms
              : [{ baseUom: filters.baseUom, activeSkuCount: 0 }],
        },
        history,
        refreshCooldown: {
          cooldownSeconds: ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS,
          retryAfterSeconds: query.refresh ? ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS : 0,
        },
        spaceUtilization: {
          zones,
          totalActiveStorageBinCount,
          totalOccupiedStorageBinCount,
          totalFillRatePercent,
          totalSoftFrozenBinCount,
        },
        abcClassification,
        deadStock,
        flowTrends,
        exceptions: {
          ...data.exceptions,
          nonDoubleCountCaveat: true,
        },
        cycleCountAccuracy,
        shrinkageAndSurplus,
        selfApprovals: data.selfApprovals,
      });
    },
  };
}
