import type { AllowedDeadStockDays, AllowedPeriodDays } from "./constants";

export interface OverviewPollingConfig {
  readonly enabled: true;
  readonly intervalMs: 9000;
  readonly idleTimeoutMs: 90000;
}

export interface DashboardPollingConfig {
  readonly enabled: false;
}

export interface NavigationShortcut {
  readonly key: string;
  readonly href: string;
}

export interface AsnProgressCounts {
  readonly draft: number;
  readonly expected: number;
  readonly inReceiving: number;
  readonly received: number;
  readonly discrepancy: number;
  readonly closed: number;
  readonly cancelled: number;
}

export interface OutboundOrderProgressCounts {
  readonly new: number;
  readonly allocated: number;
  readonly inPicking: number;
  readonly picked: number;
  readonly checked: number;
  readonly packed: number;
  readonly shipped: number;
  readonly cancelled: number;
  readonly onHoldCount: number;
  readonly vipOpenCount: number;
}

export interface SandboxAgeNotice {
  readonly sandboxSeededAt: string | null;
  readonly ageDays: number;
  readonly thresholdDays: number;
  readonly canReset: true;
}

export interface ShiftActivitySummary {
  readonly activeFloorWorkerCount: number;
  readonly activeCartCount: number;
  readonly activeTaskCount: number;
}

export interface FloorOrderQueueItem {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly partnerName: string;
  readonly isVip: boolean;
  readonly status: "picked" | "checked" | "packed";
  readonly lineCount: number;
  readonly parcelCount: number;
  readonly createdAt: string;
}

export interface AuditorAssignedBinItem {
  readonly taskId: string;
  readonly binId: string;
  readonly binBarcode: string;
  readonly pickSequence: number | null;
  readonly status: "open" | "in_progress";
}

export type OverviewScanStage = "verify" | "pack" | "ship";

export interface OverviewScanResponse {
  readonly matched: true;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly targetStage: OverviewScanStage;
  readonly redirectPath: string;
}

export interface ManagementOverviewResponse {
  readonly viewKind: "management";
  readonly warehouseId: string;
  readonly activeRole: "warehouse_manager" | "system_administrator";
  readonly isSandbox: boolean;
  readonly isOwner: boolean;
  readonly generatedAt: string;
  readonly polling: OverviewPollingConfig;
  readonly shiftActivity: ShiftActivitySummary;
  readonly taskCounts: {
    readonly byTypeAndStatus: readonly {
      readonly taskType: string;
      readonly status: string;
      readonly count: number;
    }[];
    readonly totalOpenCount: number;
    readonly totalInProgressCount: number;
    readonly totalBoundPendingCount: number;
  };
  readonly documentProgress: {
    readonly asns: AsnProgressCounts;
    readonly outboundOrders: OutboundOrderProgressCounts;
  };
  readonly stockSummary: {
    readonly stockedActiveSkuCount: number;
    readonly activeStorageBinCount: number;
    readonly occupiedStorageBinCount: number;
    readonly quarantineLotCount: number;
  };
  readonly frozenBins: {
    readonly totalFrozenCount: number;
    readonly byOrigin: {
      readonly manual: number;
      readonly shortPick: number;
      readonly cycleCount: number;
    };
    readonly shortPickReasons: readonly {
      readonly reasonCode: string;
      readonly count: number;
    }[];
  };
  readonly shortageAlerts: {
    readonly openOutboundShortageCount: number;
    readonly openOutboundDamagedCount: number;
    readonly shortShippedLast30DaysCount: number;
  };
  readonly pendingDiscrepancyAdjustmentCount: number;
  readonly sandboxAgeNotice: SandboxAgeNotice | null;
  readonly quickActions: readonly NavigationShortcut[];
}

export type FloorRoleQueue =
  | {
      readonly queueRole: "wms_operator";
      readonly draftAsnCount: number;
      readonly expectedAsnCount: number;
      readonly discrepancyAsnCount: number;
      readonly newOrderCount: number;
      readonly allocatedOrderCount: number;
      readonly unassignedTaskCount: number;
    }
  | {
      readonly queueRole: "receiver";
      readonly expectedAsnCount: number;
      readonly inReceivingAsnCount: number;
      readonly openDockTaskCount: number;
    }
  | {
      readonly queueRole: "picker";
      readonly openPutawayTaskCount: number;
      readonly openPutbackTaskCount: number;
      readonly openPickTaskCount: number;
      readonly needsTargetBinCount: number;
    }
  | {
      readonly queueRole: "checker";
      readonly pickedOrderCount: number;
      readonly completedTodayCount: number;
      readonly nextOrders: readonly FloorOrderQueueItem[];
    }
  | {
      readonly queueRole: "packer";
      readonly checkedOrderCount: number;
      readonly completedTodayCount: number;
      readonly nextOrders: readonly FloorOrderQueueItem[];
    }
  | {
      readonly queueRole: "loader";
      readonly packedOrderCount: number;
      readonly completedTodayCount: number;
      readonly nextOrders: readonly FloorOrderQueueItem[];
    };

export interface FloorOverviewResponse {
  readonly viewKind: "floor";
  readonly warehouseId: string;
  readonly activeRole: "wms_operator" | "receiver" | "picker" | "checker" | "packer" | "loader";
  readonly isSandbox: boolean;
  readonly generatedAt: string;
  readonly polling: OverviewPollingConfig;
  readonly roleQueue: FloorRoleQueue;
  readonly activeWork: {
    readonly hasActiveWork: boolean;
    readonly activeTaskId: string | null;
    readonly activeTaskType: string | null;
    readonly activeTaskStatus: string | null;
    readonly cartItemCount: number;
  };
  readonly shortcuts: readonly NavigationShortcut[];
}

export interface AuditorOverviewResponse {
  readonly viewKind: "auditor";
  readonly warehouseId: string;
  readonly activeRole: "inventory_auditor";
  readonly isSandbox: boolean;
  readonly generatedAt: string;
  readonly polling: OverviewPollingConfig;
  readonly recountQueue: {
    readonly openBlindRecountCount: number;
    readonly myInProgressRecountTaskId: string | null;
    readonly myInProgressRecountBinBarcode: string | null;
    readonly hasActiveWork: boolean;
    readonly assignedBins: readonly AuditorAssignedBinItem[];
  };
  readonly shortcuts: readonly NavigationShortcut[];
}

export type OperationalOverviewResponse =
  | ManagementOverviewResponse
  | FloorOverviewResponse
  | AuditorOverviewResponse;

export interface ZoneFillRateItem {
  readonly zoneId: string;
  readonly zoneCode: string;
  readonly zoneDisplayName: string;
  readonly activeStorageBinCount: number;
  readonly occupiedStorageBinCount: number;
  readonly fillRatePercent: number | null;
  readonly softFrozenBinCount: number;
}

export interface AbcClassificationItem {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly dispatchedQuantity: number;
  readonly sharePercent: number;
  readonly cumulativeSharePercent: number;
  readonly classification: "A" | "B" | "C";
}

export interface AbcClassificationResult {
  readonly baseUom: string | null;
  readonly hasShippedVolume: boolean;
  readonly totalDispatchedQuantity: number;
  readonly zeroVolumeActiveSkuCount: number;
  readonly totalActiveSkuCount: number;
  readonly classCounts: {
    readonly a: number;
    readonly b: number;
    readonly c: number;
  };
  readonly items: readonly AbcClassificationItem[];
}

export interface DeadStockLotItem {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly batchId: string | null;
  readonly batchNumber: string | null;
  readonly expiryDate: string | null;
  readonly binId: string;
  readonly binCanonicalAddress: string;
  readonly quantityOnHand: number;
  readonly earliestReceiptAt: string;
  readonly ageDays: number;
  readonly isBatchOnHold: boolean;
  readonly isExpired: boolean;
}

export interface DeadStockResult {
  readonly thresholdDays: AllowedDeadStockDays;
  readonly actionableLotCount: number;
  readonly excludedHeldOrExpiredLotCount: number;
  readonly actionableLots: readonly DeadStockLotItem[];
  readonly excludedLots: readonly DeadStockLotItem[];
}

export interface DailyFlowPoint {
  readonly date: string;
  readonly isPartialCurrentDay: boolean;
  readonly inboundSupplierReceiptQuantity: number;
  readonly outboundDispatchQuantity: number;
  readonly quarantineReturnToSupplierQuantity: number;
}

export interface DailyFlowSeriesResult {
  readonly baseUom: string | null;
  readonly totals: {
    readonly inboundSupplierReceiptQuantity: number;
    readonly outboundDispatchQuantity: number;
    readonly quarantineReturnToSupplierQuantity: number;
  };
  readonly points: readonly DailyFlowPoint[];
}

export interface CycleCountAccuracyResult {
  readonly completedTaskCount: number;
  readonly exactMatchTaskCount: number;
  readonly varianceOrUnmatchedTaskCount: number;
  readonly unmatchedFindingTaskCount: number;
  readonly accuracyPercent: number | null;
  readonly pendingReviewCount: number;
  readonly excludedCancelledTaskCount: number;
  readonly excludedRejectedAttemptCount: number;
}

export interface ShrinkageReasonBreakdown {
  readonly reasonCode: string;
  readonly direction: "write_off" | "surplus" | "excluded_opening_balance";
  readonly quantity: number;
}

export interface ShrinkageAndSurplusResult {
  readonly baseUom: string | null;
  readonly totalWriteOffQuantity: number;
  readonly quarantineScrapQuantity: number;
  readonly otherWriteOffQuantity: number;
  readonly totalSurplusQuantity: number;
  readonly excludedOpeningBalanceQuantity: number;
  readonly byReasonCode: readonly ShrinkageReasonBreakdown[];
}

export interface SelfApprovedRecordSummary {
  readonly adjustmentId: string;
  readonly binCanonicalAddress: string;
  readonly selfApprovalBadge: "sole_supervisor_self_approved" | "sandbox_self_approved";
  readonly selfApprovalReasonCode: string | null;
  readonly resolvedAt: string;
  readonly reviewPath: string;
}

export interface SelfApprovalsSummary {
  readonly totalSelfApprovedCount: number;
  readonly sandboxSelfApprovedCount: number;
  readonly soleSupervisorSelfApprovedCount: number;
  readonly records: readonly SelfApprovedRecordSummary[];
}

export interface AnalyticalDashboardResponse {
  readonly warehouseId: string;
  readonly generatedAt: string;
  readonly polling: DashboardPollingConfig;
  readonly filters: {
    readonly periodDays: AllowedPeriodDays;
    readonly deadStockDays: AllowedDeadStockDays;
    readonly selectedBaseUom: string | null;
    readonly availableBaseUoms: readonly {
      readonly baseUom: string;
      readonly activeSkuCount: number;
    }[];
  };
  readonly history: {
    readonly earliestRecordAt: string;
    readonly recordedCalendarDays: number;
    readonly isShortForPeriod: boolean;
    readonly isShortForDeadStock: boolean;
  };
  readonly refreshCooldown: {
    readonly cooldownSeconds: number;
    readonly retryAfterSeconds: number;
  };
  readonly spaceUtilization: {
    readonly zones: readonly ZoneFillRateItem[];
    readonly totalActiveStorageBinCount: number;
    readonly totalOccupiedStorageBinCount: number;
    readonly totalFillRatePercent: number | null;
    readonly totalSoftFrozenBinCount: number;
  };
  readonly abcClassification: AbcClassificationResult;
  readonly deadStock: DeadStockResult;
  readonly flowTrends: DailyFlowSeriesResult;
  readonly exceptions: {
    readonly checkerDiscrepancyLineCount: number;
    readonly checkerShortageLineCount: number;
    readonly checkerDamagedLineCount: number;
    readonly distinctShortPickFreezeHoldCount: number;
    readonly activeShortPickFreezeHoldCount: number;
    readonly resolvedShortPickFreezeHoldCount: number;
    readonly nonDoubleCountCaveat: true;
  };
  readonly cycleCountAccuracy: CycleCountAccuracyResult;
  readonly shrinkageAndSurplus: ShrinkageAndSurplusResult;
  readonly selfApprovals: SelfApprovalsSummary;
}
