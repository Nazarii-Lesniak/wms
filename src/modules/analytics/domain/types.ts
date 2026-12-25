import type { AllowedDeadStockDays, AllowedPeriodDays } from "./constants";

export interface ManagementOverviewResponse {
  readonly viewKind: "management";
  readonly warehouseId: string;
  readonly activeRole: "warehouse_manager" | "system_administrator";
  readonly isSandbox: boolean;
  readonly isOwner: boolean;
  readonly sandboxAgeDays: number | null;
  readonly showSandboxAgeNudge: boolean;
  readonly activeTaskCounts: readonly {
    readonly taskType: string;
    readonly status: string;
    readonly count: number;
  }[];
  readonly asnProgressCounts: readonly {
    readonly status: string;
    readonly count: number;
  }[];
  readonly outboundProgressCounts: readonly {
    readonly status: string;
    readonly count: number;
  }[];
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
  readonly allowedQuickActions: readonly string[];
  readonly generatedAt: string;
}

export interface FloorOverviewResponse {
  readonly viewKind: "floor";
  readonly warehouseId: string;
  readonly activeRole: "wms_operator" | "receiver" | "picker" | "checker" | "packer" | "loader";
  readonly activeTaskOrCart: {
    readonly hasActiveWork: boolean;
    readonly taskId: string | null;
    readonly taskType: string | null;
    readonly status: string | null;
    readonly cartItemCount: number;
  };
  readonly queues: Readonly<Record<string, number>>;
  readonly shortcuts: readonly {
    readonly id: string;
    readonly href: string;
  }[];
  readonly generatedAt: string;
}

export interface AuditorOverviewResponse {
  readonly viewKind: "auditor";
  readonly warehouseId: string;
  readonly activeRole: "inventory_auditor";
  readonly blindRecountQueues: {
    readonly queuedCount: number;
    readonly inProgressByMeCount: number;
  };
  readonly activeRecountTaskId: string | null;
  readonly generatedAt: string;
}

export type OperationalOverviewResponse =
  | ManagementOverviewResponse
  | FloorOverviewResponse
  | AuditorOverviewResponse;

export interface ZoneFillRateItem {
  readonly zoneId: string;
  readonly zoneCode: string;
  readonly zoneName: string;
  readonly activeBinsCount: number;
  readonly occupiedBinsCount: number;
  readonly frozenBinsCount: number;
  readonly fillRatePercent: number | null;
}

export interface AbcClassificationItem {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly shippedQuantity: number;
  readonly sharePercent: number;
  readonly cumulativePercent: number;
  readonly abcClass: "A" | "B" | "C";
}

export interface AbcClassificationResult {
  readonly hasShippedVolume: boolean;
  readonly totalShippedQuantity: number;
  readonly zeroVolumeActiveSkusCount: number;
  readonly items: readonly AbcClassificationItem[];
}

export interface DeadStockLotItem {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly batchId: string | null;
  readonly batchCode: string | null;
  readonly binId: string;
  readonly canonicalAddress: string;
  readonly quantityOnHand: number;
  readonly ageDays: number;
  readonly isBatchHold: boolean;
  readonly isExpired: boolean;
}

export interface DeadStockResult {
  readonly thresholdDays: AllowedDeadStockDays;
  readonly actionableCount: number;
  readonly actionableLots: readonly DeadStockLotItem[];
  readonly heldOrExpiredCount: number;
  readonly heldOrExpiredLots: readonly DeadStockLotItem[];
}

export interface DailyFlowPoint {
  readonly day: string;
  readonly inboundQuantity: number;
  readonly outboundQuantity: number;
  readonly returnToSupplierQuantity: number;
  readonly isPartialToday: boolean;
}

export interface DailyFlowSeriesResult {
  readonly periodDays: AllowedPeriodDays;
  readonly timezone: string;
  readonly days: readonly DailyFlowPoint[];
  readonly totalInboundQuantity: number;
  readonly totalOutboundQuantity: number;
  readonly totalReturnToSupplierQuantity: number;
}

export interface CycleCountAccuracyResult {
  readonly completedTasksCount: number;
  readonly accurateTasksCount: number;
  readonly accuracyPercent: number | null;
  readonly pendingReviewCount: number;
  readonly selfApprovedCount: number;
}

export interface ShrinkageAndSurplusResult {
  readonly totalWriteOffQuantity: number;
  readonly quarantineWriteOffQuantity: number;
  readonly totalSurplusQuantity: number;
  readonly selfApprovedCount: number;
  readonly byReasonCode: readonly {
    readonly reasonCode: string;
    readonly movementKind: string;
    readonly isLoss: boolean;
    readonly quantity: number;
    readonly selfApprovedCount: number;
  }[];
}

export interface AnalyticalDashboardResponse {
  readonly warehouseId: string;
  readonly timezone: string;
  readonly filters: {
    readonly periodDays: AllowedPeriodDays;
    readonly deadStockDays: AllowedDeadStockDays;
    readonly baseUom: string;
    readonly availableBaseUoms: readonly string[];
  };
  readonly history: {
    readonly recordedDays: number;
    readonly isShortHistory: boolean;
  };
  readonly refreshCooldown: {
    readonly cooldownSeconds: number;
    readonly nextAllowedAt: string | null;
  };
  readonly spaceUtilization: {
    readonly zones: readonly ZoneFillRateItem[];
    readonly totalActiveStorageBins: number;
    readonly totalOccupiedStorageBins: number;
    readonly totalFrozenStorageBins: number;
  };
  readonly abcClassification: AbcClassificationResult;
  readonly deadStock: DeadStockResult;
  readonly flowTrends: DailyFlowSeriesResult;
  readonly exceptions: {
    readonly checkerDiscrepancyLinesCount: number;
    readonly distinctShortPickFreezeCount: number;
  };
  readonly cycleCountAccuracy: CycleCountAccuracyResult;
  readonly shrinkageAndSurplus: ShrinkageAndSurplusResult;
  readonly generatedAt: string;
}
