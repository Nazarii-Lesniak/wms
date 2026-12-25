import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS,
  type AnalyticalDashboardResponse,
  type AuditorOverviewResponse,
  analyticsManagementRoleRequiredError,
  analyticsRefreshCooldownActiveError,
  buildContinuousDailyFlowSeries,
  computeAbcClassification,
  computeCycleCountAccuracy,
  computeHistorySpanDays,
  computeZoneFillRates,
  type FloorOverviewResponse,
  type ManagementOverviewResponse,
  type OperationalOverviewResponse,
  parseDashboardFilters,
  pickDefaultBaseUom,
  splitDeadStockLots,
  summarizeShrinkageAndSurplus,
} from "../domain";
import type { AnalyticsPorts, OverviewRawData } from "./ports";

const SANDBOX_AGE_NUDGE_THRESHOLD_DAYS = 14;

export interface AnalyticalDashboardQueryInput {
  readonly periodDays?: unknown;
  readonly deadStockDays?: unknown;
  readonly baseUom?: unknown;
  readonly refresh?: boolean;
}

function buildManagementQuickActions(
  activeRole: "warehouse_manager" | "system_administrator",
): readonly string[] {
  if (activeRole === "warehouse_manager") {
    return [
      "review_adjustments",
      "launch_cycle_count",
      "manage_freeze_holds",
      "open_analytical_dashboard",
    ];
  }
  return ["manage_staff", "warehouse_settings", "open_analytical_dashboard"];
}

function buildFloorQueuesAndShortcuts(
  role: FloorOverviewResponse["activeRole"],
  warehouseId: string,
  raw: OverviewRawData["floorQueues"],
): {
  readonly queues: Readonly<Record<string, number>>;
  readonly shortcuts: readonly { readonly id: string; readonly href: string }[];
} {
  switch (role) {
    case "wms_operator":
      return {
        queues: {
          draftExpectedDiscrepancyAsns: raw.draftExpectedDiscrepancyAsns,
          newAllocatedOrders: raw.newAllocatedOrders,
          unassignedTasks: raw.unassignedTasks,
        },
        shortcuts: [
          { id: "inbound_asns", href: `/w/${warehouseId}/inbound` },
          { id: "outbound_orders", href: `/w/${warehouseId}/outbound` },
          { id: "task_queue", href: `/w/${warehouseId}/tasks` },
        ],
      };
    case "receiver":
      return {
        queues: {
          expectedInReceivingAsns: raw.expectedInReceivingAsns,
          dockTasks: raw.dockTasks,
        },
        shortcuts: [{ id: "receiving_asns", href: `/w/${warehouseId}/inbound` }],
      };
    case "picker":
      return {
        queues: {
          openPutawayTasks: raw.openPutawayTasks,
          openPutbackTasks: raw.openPutbackTasks,
          openPickTasks: raw.openPickTasks,
          needsTargetBinCount: raw.needsTargetBinCount,
        },
        shortcuts: [
          { id: "putaway_tasks", href: `/w/${warehouseId}/tasks` },
          { id: "picking_queue", href: `/w/${warehouseId}/outbound` },
        ],
      };
    case "checker":
      return {
        queues: { pickedOrdersAwaitingCheck: raw.pickedOrdersAwaitingCheck },
        shortcuts: [{ id: "check_orders", href: `/w/${warehouseId}/outbound` }],
      };
    case "packer":
      return {
        queues: { checkedOrdersAwaitingPack: raw.checkedOrdersAwaitingPack },
        shortcuts: [{ id: "pack_orders", href: `/w/${warehouseId}/outbound` }],
      };
    case "loader":
      return {
        queues: { packedOrdersAwaitingLoad: raw.packedOrdersAwaitingLoad },
        shortcuts: [{ id: "load_orders", href: `/w/${warehouseId}/outbound` }],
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
      const raw = await ports.readOverviewData(warehouseId, userId);

      if (membership.activeRole === "inventory_auditor") {
        const response: AuditorOverviewResponse = {
          viewKind: "auditor",
          warehouseId,
          activeRole: "inventory_auditor",
          blindRecountQueues: {
            queuedCount: raw.auditorQueues.queuedCount,
            inProgressByMeCount: raw.auditorQueues.inProgressByMeCount,
          },
          activeRecountTaskId: raw.auditorQueues.activeRecountTaskId,
          generatedAt: now.toISOString(),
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
          ? Math.max(0, Math.floor((now.getTime() - referenceDate.getTime()) / 86_400_000))
          : null;

        const response: ManagementOverviewResponse = {
          viewKind: "management",
          warehouseId,
          activeRole: membership.activeRole,
          isSandbox: membership.isSandbox,
          isOwner: membership.isOwner,
          sandboxAgeDays,
          showSandboxAgeNudge:
            membership.isSandbox &&
            membership.isOwner &&
            sandboxAgeDays !== null &&
            sandboxAgeDays >= SANDBOX_AGE_NUDGE_THRESHOLD_DAYS,
          activeTaskCounts: raw.activeTaskCounts,
          asnProgressCounts: raw.asnProgressCounts,
          outboundProgressCounts: raw.outboundProgressCounts,
          stockedActiveSkusCount: raw.stockedActiveSkusCount,
          stockedActiveBinsCount: raw.stockedActiveBinsCount,
          frozenBinsCount: raw.frozenBinsCount,
          shortPickFreezeCount: raw.shortPickFreezeCount,
          frozenBinReasons: raw.frozenBinReasons,
          outboundShortageAlertsCount: raw.outboundShortageAlertsCount,
          pendingAdjustmentsCount: raw.pendingAdjustmentsCount,
          allowedQuickActions: buildManagementQuickActions(membership.activeRole),
          generatedAt: now.toISOString(),
        };
        return ok(response);
      }

      const floorRole = membership.activeRole as FloorOverviewResponse["activeRole"];
      const { queues, shortcuts } = buildFloorQueuesAndShortcuts(
        floorRole,
        warehouseId,
        raw.floorQueues,
      );

      const response: FloorOverviewResponse = {
        viewKind: "floor",
        warehouseId,
        activeRole: floorRole,
        activeTaskOrCart: raw.activeTaskOrCart,
        queues,
        shortcuts,
        generatedAt: now.toISOString(),
      };
      return ok(response);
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

      if (query.refresh) {
        const cooldown = await ports.consumeManualRefreshCooldown(warehouseId, userId, now);
        if (!cooldown.allowed) {
          return err(analyticsRefreshCooldownActiveError(cooldown.retryAfterSeconds));
        }
      }

      // Preliminary read for available UoMs to validate filter strictly.
      const preliminary = await ports.readDashboardData({
        warehouseId,
        timezone: membership.timezone,
        periodDays: 30,
        deadStockDays: 30,
        baseUom: "piece",
        now,
      });

      const availableBaseUoms = preliminary.availableUoms.map((item) => item.baseUom);
      const defaultUom = pickDefaultBaseUom(preliminary.availableUoms);
      const parsedFilters = parseDashboardFilters({
        periodDays: query.periodDays,
        deadStockDays: query.deadStockDays,
        baseUom: query.baseUom ?? defaultUom,
        availableUoms: availableBaseUoms,
      });
      if (!parsedFilters.ok) {
        return parsedFilters;
      }

      const filters = parsedFilters.value;
      const data =
        filters.periodDays === 30 && filters.deadStockDays === 30 && filters.baseUom === "piece"
          ? preliminary
          : await ports.readDashboardData({
              warehouseId,
              timezone: membership.timezone,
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
      const totalActiveStorageBins = zones.reduce((sum, z) => sum + z.activeBinsCount, 0);
      const totalOccupiedStorageBins = zones.reduce((sum, z) => sum + z.occupiedBinsCount, 0);
      const totalFrozenStorageBins = zones.reduce((sum, z) => sum + z.frozenBinsCount, 0);

      const history = computeHistorySpanDays(
        data.earliestRecordAt,
        Math.max(filters.periodDays, filters.deadStockDays),
        membership.timezone,
        now,
      );

      const abcClassification = computeAbcClassification(
        data.dispatchedBySku,
        data.zeroVolumeActiveSkusCount,
      );
      const deadStock = splitDeadStockLots(
        data.deadStockCandidates,
        filters.deadStockDays,
        membership.timezone,
        now,
      );
      const flowTrends = buildContinuousDailyFlowSeries(
        filters.periodDays,
        membership.timezone,
        now,
        data.dailyFlowBuckets,
      );
      const cycleCountAccuracy = computeCycleCountAccuracy(data.cycleCountStats);
      const shrinkageAndSurplus = summarizeShrinkageAndSurplus(
        data.adjustmentTotals.map((item) => ({
          ...item,
          isSelfApproved: membership.isSandbox,
        })),
      );

      return ok({
        warehouseId,
        timezone: membership.timezone,
        filters: {
          periodDays: filters.periodDays,
          deadStockDays: filters.deadStockDays,
          baseUom: filters.baseUom,
          availableBaseUoms: availableBaseUoms.length > 0 ? availableBaseUoms : [filters.baseUom],
        },
        history,
        refreshCooldown: {
          cooldownSeconds: ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS,
          nextAllowedAt: query.refresh
            ? new Date(
                now.getTime() + ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS * 1000,
              ).toISOString()
            : null,
        },
        spaceUtilization: {
          zones,
          totalActiveStorageBins,
          totalOccupiedStorageBins,
          totalFrozenStorageBins,
        },
        abcClassification,
        deadStock,
        flowTrends,
        exceptions: {
          checkerDiscrepancyLinesCount: data.checkerDiscrepancyLinesCount,
          distinctShortPickFreezeCount: data.distinctShortPickFreezeCount,
        },
        cycleCountAccuracy,
        shrinkageAndSurplus,
        generatedAt: now.toISOString(),
      });
    },
  };
}
