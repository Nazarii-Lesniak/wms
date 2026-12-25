import type {
  AdjustmentReasonTotalRow,
  DailyExternalFlowRow,
  DeadStockCandidateRow,
  DispatchedSkuVolumeRow,
} from "@/modules/inventory";
import type {
  AllowedDeadStockDays,
  AllowedPeriodDays,
  BaseUomSkuCount,
  ZoneFillRateInput,
} from "../domain";

export interface AnalyticsWarehouseMembership {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: string;
  readonly isOwner: boolean;
  readonly isSandbox: boolean;
  readonly timezone: string;
  readonly sandboxSeededAt: Date | null;
  readonly createdAt: Date;
}

export interface OverviewRawData {
  readonly activeTaskCounts: readonly {
    readonly taskType: string;
    readonly status: string;
    readonly count: number;
  }[];
  readonly asnProgressCounts: readonly { readonly status: string; readonly count: number }[];
  readonly outboundProgressCounts: readonly { readonly status: string; readonly count: number }[];
  readonly stockedActiveSkusCount: number;
  readonly stockedActiveBinsCount: number;
  readonly frozenBinsCount: number;
  readonly shortPickFreezeCount: number;
  readonly frozenBinReasons: readonly {
    readonly binId: string;
    readonly canonicalAddress: string;
    readonly holdOrigin: string;
    readonly reason: string;
  }[];
  readonly outboundShortageAlertsCount: number;
  readonly pendingAdjustmentsCount: number;
  readonly floorQueues: {
    readonly draftExpectedDiscrepancyAsns: number;
    readonly newAllocatedOrders: number;
    readonly unassignedTasks: number;
    readonly expectedInReceivingAsns: number;
    readonly dockTasks: number;
    readonly openPutawayTasks: number;
    readonly openPutbackTasks: number;
    readonly openPickTasks: number;
    readonly needsTargetBinCount: number;
    readonly pickedOrdersAwaitingCheck: number;
    readonly checkedOrdersAwaitingPack: number;
    readonly packedOrdersAwaitingLoad: number;
  };
  readonly activeTaskOrCart: {
    readonly hasActiveWork: boolean;
    readonly taskId: string | null;
    readonly taskType: string | null;
    readonly status: string | null;
    readonly cartItemCount: number;
  };
  readonly auditorQueues: {
    readonly queuedCount: number;
    readonly inProgressByMeCount: number;
    readonly activeRecountTaskId: string | null;
  };
}

export interface DashboardRawData {
  readonly availableUoms: readonly BaseUomSkuCount[];
  readonly earliestRecordAt: Date;
  readonly storageZones: readonly ZoneFillRateInput[];
  readonly dispatchedBySku: readonly DispatchedSkuVolumeRow[];
  readonly zeroVolumeActiveSkusCount: number;
  readonly deadStockCandidates: readonly DeadStockCandidateRow[];
  readonly dailyFlowBuckets: readonly DailyExternalFlowRow[];
  readonly checkerDiscrepancyLinesCount: number;
  readonly distinctShortPickFreezeCount: number;
  readonly cycleCountStats: {
    readonly completedTasksCount: number;
    readonly accurateTasksCount: number;
    readonly pendingReviewCount: number;
    readonly selfApprovedCount: number;
  };
  readonly adjustmentTotals: readonly AdjustmentReasonTotalRow[];
}

export interface AnalyticsPorts {
  now(): Date;
  findMembership(warehouseId: string, userId: string): Promise<AnalyticsWarehouseMembership | null>;
  recordManagementBalanceView(input: {
    readonly warehouseId: string;
    readonly userId: string;
    readonly activeRole: "warehouse_manager" | "system_administrator";
  }): Promise<void>;
  readOverviewData(warehouseId: string, userId: string): Promise<OverviewRawData>;
  consumeManualRefreshCooldown(
    warehouseId: string,
    userId: string,
    now: Date,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  readDashboardData(input: {
    readonly warehouseId: string;
    readonly timezone: string;
    readonly periodDays: AllowedPeriodDays;
    readonly deadStockDays: AllowedDeadStockDays;
    readonly baseUom: string;
    readonly now: Date;
  }): Promise<DashboardRawData>;
}
