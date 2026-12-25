import type {
  AuditBalanceViewLogRecord,
  BinFreezeHoldRecord,
  CycleCountCampaignBinRecord,
  CycleCountCampaignRecord,
  DiscrepancyAdjustmentLineRecord,
  DiscrepancyAdjustmentRecord,
  UnmatchedFindingRecord,
} from "@/shared/db/schema";

const DEFAULT_WAREHOUSE_ID = "01950000-0000-7000-8000-000000000010";
const DEFAULT_USER_ID = "01950000-0000-7000-8000-000000000020";
const DEFAULT_BIN_ID = "01950000-0000-7000-8000-000000000030";
const DEFAULT_TASK_ID = "01950000-0000-7000-8000-000000000040";
const DEFAULT_CAMPAIGN_ID = "01950000-0000-7000-8000-000000000050";
const DEFAULT_ADJUSTMENT_ID = "01950000-0000-7000-8000-000000000060";
const DEFAULT_SKU_ID = "01950000-0000-7000-8000-000000000070";

export const SYNTHETIC_AUDIT_TEST_EMAILS = {
  manager: "audit-manager@example.test",
  auditor: "audit-auditor@example.test",
  dispatcher: "audit-dispatcher@example.test",
} as const;

export function buildBinFreezeHold(
  overrides: Partial<BinFreezeHoldRecord> = {},
): BinFreezeHoldRecord {
  const now = new Date("2026-12-24T08:00:00.000Z");
  return {
    id: "01950000-0000-7000-8000-000000000101",
    warehouseId: DEFAULT_WAREHOUSE_ID,
    binId: DEFAULT_BIN_ID,
    holdOrigin: "cycle_count",
    reasonCode: "inventory_discrepancy_cycle_count",
    note: null,
    isActive: true,
    placedByUserId: DEFAULT_USER_ID,
    placedAt: now,
    releasedByUserId: null,
    releasedAt: null,
    releaseReasonCode: null,
    releaseNote: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function buildCycleCountCampaign(
  overrides: Partial<CycleCountCampaignRecord> = {},
): CycleCountCampaignRecord {
  const now = new Date("2026-12-24T08:00:00.000Z");
  return {
    id: DEFAULT_CAMPAIGN_ID,
    warehouseId: DEFAULT_WAREHOUSE_ID,
    title: "Zone A Morning Count",
    selectionMode: "bins",
    isSkuScoped: false,
    targetZoneId: null,
    targetAisleFrom: null,
    targetAisleTo: null,
    targetSkuIds: [],
    status: "in_progress",
    totalBinsCount: 1,
    completedBinsCount: 0,
    cancelledBinsCount: 0,
    createdByUserId: DEFAULT_USER_ID,
    completedAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function buildCycleCountCampaignBin(
  overrides: Partial<CycleCountCampaignBinRecord> = {},
): CycleCountCampaignBinRecord {
  const now = new Date("2026-12-24T08:00:00.000Z");
  return {
    id: "01950000-0000-7000-8000-000000000201",
    warehouseId: DEFAULT_WAREHOUSE_ID,
    campaignId: DEFAULT_CAMPAIGN_ID,
    binId: DEFAULT_BIN_ID,
    linkStatus: "active",
    warehouseTaskId: DEFAULT_TASK_ID,
    discrepancyAdjustmentId: null,
    isSharedLink: false,
    hadAllocatedWarning: false,
    hadExpectedWarning: false,
    settledAt: null,
    cancelledByUserId: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function buildDiscrepancyAdjustment(
  overrides: Partial<DiscrepancyAdjustmentRecord> = {},
): DiscrepancyAdjustmentRecord {
  const now = new Date("2026-12-24T08:00:00.000Z");
  return {
    id: DEFAULT_ADJUSTMENT_ID,
    warehouseId: DEFAULT_WAREHOUSE_ID,
    binId: DEFAULT_BIN_ID,
    warehouseTaskId: DEFAULT_TASK_ID,
    attemptNumber: 1,
    status: "pending_review",
    countedByUserId: DEFAULT_USER_ID,
    countedAt: now,
    confirmedEmptyBin: false,
    priorBalanceViewedFlag: false,
    priorBalanceViewedAt: null,
    sameAuditorRecountBadge: false,
    defaultQuarantineBinId: null,
    resolvedByUserId: null,
    resolvedAt: null,
    approvalReasonCode: null,
    selfApprovalBadge: null,
    selfApprovalReasonCode: null,
    selfApprovalExplanation: null,
    rejectionReasonCode: null,
    rejectionReasonExplanation: null,
    nextRecountTaskId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function buildDiscrepancyAdjustmentLine(
  overrides: Partial<DiscrepancyAdjustmentLineRecord> = {},
): DiscrepancyAdjustmentLineRecord {
  const now = new Date("2026-12-24T08:00:00.000Z");
  return {
    id: "01950000-0000-7000-8000-000000000301",
    warehouseId: DEFAULT_WAREHOUSE_ID,
    discrepancyAdjustmentId: DEFAULT_ADJUSTMENT_ID,
    skuId: DEFAULT_SKU_ID,
    batchId: null,
    qualityStatus: "good",
    expectedQuantity: 10,
    countedQuantity: 8,
    varianceQuantity: -2,
    outcomeTag: "shorted",
    targetQuarantineBinId: null,
    createdAt: now,
    ...overrides,
  };
}

export function buildUnmatchedFinding(
  overrides: Partial<UnmatchedFindingRecord> = {},
): UnmatchedFindingRecord {
  const now = new Date("2026-12-24T08:00:00.000Z");
  return {
    id: "01950000-0000-7000-8000-000000000401",
    warehouseId: DEFAULT_WAREHOUSE_ID,
    discrepancyAdjustmentId: DEFAULT_ADJUSTMENT_ID,
    findingKind: "defect_in_storage",
    scannedSkuCode: "SKU-DMG-01",
    scannedBatchCode: null,
    quantity: 1,
    note: "Crushed carton in storage bin",
    linkedSkuId: DEFAULT_SKU_ID,
    linkedBatchId: null,
    relinkedByUserId: null,
    relinkedAt: null,
    targetQuarantineBinId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function buildAuditBalanceViewLog(
  overrides: Partial<AuditBalanceViewLogRecord> = {},
): AuditBalanceViewLogRecord {
  return {
    warehouseId: DEFAULT_WAREHOUSE_ID,
    userId: DEFAULT_USER_ID,
    lastViewedAt: new Date("2026-12-24T07:45:00.000Z"),
    ...overrides,
  };
}
