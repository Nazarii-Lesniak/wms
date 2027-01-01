import type {
  AdjustmentReasonTotalRow,
  DailyExternalFlowRow,
  DeadStockCandidateRow,
  DispatchedSkuVolumeRow,
} from "@/modules/inventory";
import type {
  AllowedDeadStockDays,
  AllowedPeriodDays,
  AsnProgressCounts,
  AuditorAssignedBinItem,
  BaseUomSkuCount,
  FloorOrderQueueItem,
  OutboundOrderProgressCounts,
  SelfApprovedRecordSummary,
  ShiftActivitySummary,
  ZoneFillRateInput,
} from "../domain";

export interface AnalyticsWarehouseMembership {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: string;
  readonly isOwner: boolean;
  readonly isSandbox: boolean;
  readonly sandboxSeededAt: Date | null;
  readonly createdAt: Date;
}

export interface OverviewRawData {
  readonly activeTaskCounts: readonly {
    readonly taskType: string;
    readonly status: string;
    readonly count: number;
  }[];
  readonly shiftActivity: ShiftActivitySummary;
  readonly asnProgressCounts: AsnProgressCounts;
  readonly outboundProgressCounts: OutboundOrderProgressCounts;
  readonly stockedActiveSkusCount: number;
  readonly activeStorageBinCount: number;
  readonly stockedActiveBinsCount: number;
  readonly quarantineLotCount: number;
  readonly frozenBinsCount: number;
  readonly manualFreezeCount: number;
  readonly shortPickFreezeCount: number;
  readonly cycleCountFreezeCount: number;
  readonly shortPickReasons: readonly {
    readonly reasonCode: string;
    readonly count: number;
  }[];
  readonly shortageAlerts: {
    readonly openOutboundShortageCount: number;
    readonly openOutboundDamagedCount: number;
    readonly shortShippedLast30DaysCount: number;
  };
  readonly pendingAdjustmentsCount: number;
  readonly floorQueues: {
    readonly draftAsns: number;
    readonly expectedAsns: number;
    readonly inReceivingAsns: number;
    readonly discrepancyAsns: number;
    readonly newOrders: number;
    readonly allocatedOrders: number;
    readonly unassignedTasks: number;
    readonly openDockTasks: number;
    readonly openPutawayTasks: number;
    readonly openPutbackTasks: number;
    readonly openPickTasks: number;
    readonly needsTargetBinCount: number;
    readonly pickedOrdersAwaitingCheck: number;
    readonly checkedOrdersAwaitingPack: number;
    readonly packedOrdersAwaitingLoad: number;
    readonly checkerCompletedTodayCount: number;
    readonly packerCompletedTodayCount: number;
    readonly loaderCompletedTodayCount: number;
    readonly nextPickedOrders: readonly FloorOrderQueueItem[];
    readonly nextCheckedOrders: readonly FloorOrderQueueItem[];
    readonly nextPackedOrders: readonly FloorOrderQueueItem[];
  };
  readonly activeTaskOrCart: {
    readonly hasActiveWork: boolean;
    readonly activeTaskId: string | null;
    readonly activeTaskType: string | null;
    readonly activeTaskStatus: string | null;
    readonly cartItemCount: number;
  };
  readonly auditorQueues: {
    readonly openBlindRecountCount: number;
    readonly myInProgressRecountTaskId: string | null;
    readonly myInProgressRecountBinBarcode: string | null;
    readonly hasActiveWork: boolean;
    readonly assignedBins: readonly AuditorAssignedBinItem[];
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
  readonly exceptions: {
    readonly checkerDiscrepancyLineCount: number;
    readonly checkerShortageLineCount: number;
    readonly checkerDamagedLineCount: number;
    readonly distinctShortPickFreezeHoldCount: number;
    readonly activeShortPickFreezeHoldCount: number;
    readonly resolvedShortPickFreezeHoldCount: number;
  };
  readonly cycleCountStats: {
    readonly completedTaskCount: number;
    readonly exactMatchTaskCount: number;
    readonly unmatchedFindingTaskCount: number;
    readonly pendingReviewCount: number;
    readonly excludedCancelledTaskCount: number;
    readonly excludedRejectedAttemptCount: number;
  };
  readonly adjustmentTotals: readonly AdjustmentReasonTotalRow[];
  readonly selfApprovals: {
    readonly totalSelfApprovedCount: number;
    readonly sandboxSelfApprovedCount: number;
    readonly soleSupervisorSelfApprovedCount: number;
    readonly records: readonly SelfApprovedRecordSummary[];
  };
}

export interface AnalyticsPorts {
  now(): Date;
  findMembership(warehouseId: string, userId: string): Promise<AnalyticsWarehouseMembership | null>;
  recordManagementBalanceView(input: {
    readonly warehouseId: string;
    readonly userId: string;
    readonly activeRole: "warehouse_manager" | "system_administrator";
  }): Promise<void>;
  readOverviewData(warehouseId: string, userId: string, now: Date): Promise<OverviewRawData>;
  findOverviewScanTarget(input: {
    readonly warehouseId: string;
    readonly role: "checker" | "packer" | "loader";
    readonly code: string;
  }): Promise<{ readonly orderId: string; readonly orderNumber: string } | null>;
  readAvailableBaseUoms(warehouseId: string): Promise<readonly BaseUomSkuCount[]>;
  consumeManualRefreshCooldown(
    warehouseId: string,
    userId: string,
    now: Date,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  readDashboardData(input: {
    readonly warehouseId: string;
    readonly periodDays: AllowedPeriodDays;
    readonly deadStockDays: AllowedDeadStockDays;
    readonly baseUom: string;
    readonly now: Date;
  }): Promise<DashboardRawData>;
}
