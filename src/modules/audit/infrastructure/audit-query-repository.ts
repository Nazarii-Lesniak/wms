import { and, asc, desc, eq, gt, ilike, inArray, lt, or, sql } from "drizzle-orm";
import type { OperationalRole } from "@/modules/warehouses";
import { getDatabase } from "@/shared/db/client";
import {
  bins,
  type CycleCountCampaignBinRecord,
  type CycleCountCampaignRecord,
  cycleCountCampaignBins,
  cycleCountCampaigns,
  type DiscrepancyAdjustmentLineRecord,
  type DiscrepancyAdjustmentRecord,
  discrepancyAdjustmentLines,
  discrepancyAdjustments,
  skuPackaging,
  skus,
  type UnmatchedFindingRecord,
  unmatchedFindings,
  warehouseTasks,
  zones,
} from "@/shared/db/schema";

export interface AuditCursor {
  readonly createdAt: Date;
  readonly id: string;
}

export interface AuditCursorPage<T> {
  readonly items: readonly T[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
}

export function encodeAuditCursor(cursor: AuditCursor): string {
  const payload = JSON.stringify({
    createdAt: cursor.createdAt.toISOString(),
    id: cursor.id,
  });
  return Buffer.from(payload, "utf8").toString("base64url");
}

export function decodeAuditCursor(encoded: string | null | undefined): AuditCursor | null {
  if (!encoded) {
    return null;
  }
  try {
    const raw = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { createdAt?: unknown; id?: unknown };
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string") {
      return null;
    }
    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime())) {
      return null;
    }
    return { createdAt, id: parsed.id };
  } catch {
    return null;
  }
}

export interface CampaignQueryFilterResolution {
  readonly effectiveSkuId: string | null;
  readonly allowTitleSearchOnSkuScoped: boolean;
}

export function buildCampaignQueryFilters(input: {
  readonly activeRole: OperationalRole;
  readonly search?: string | null;
  readonly skuId?: string | null;
}): CampaignQueryFilterResolution {
  // Prevent blind-count SKU oracle leaks by dropping skuId and excluding SKU-scoped titles for auditors (ADR-0005).
  if (input.activeRole === "inventory_auditor") {
    return {
      effectiveSkuId: null,
      allowTitleSearchOnSkuScoped: false,
    };
  }
  return {
    effectiveSkuId: input.skuId ?? null,
    allowTitleSearchOnSkuScoped: true,
  };
}

export interface CampaignSummaryFull {
  readonly id: string;
  readonly warehouseId: string;
  readonly displayLabel: string;
  readonly selectionMode: string;
  readonly isSkuScoped: boolean;
  readonly targetZoneId: string | null;
  readonly targetAisleFrom: string | null;
  readonly targetAisleTo: string | null;
  readonly targetSkuIds: readonly string[];
  readonly status: string;
  readonly totalBinsCount: number;
  readonly completedBinsCount: number;
  readonly cancelledBinsCount: number;
  readonly createdByUserId: string;
  readonly completedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly createdAt: Date;
}

export interface CampaignSummaryRedacted {
  readonly id: string;
  readonly warehouseId: string;
  readonly displayLabel: string | null;
  readonly selectionMode: string;
  readonly isSkuScoped: boolean;
  readonly status: string;
  readonly totalBinsCount: number;
  readonly completedBinsCount: number;
  readonly cancelledBinsCount: number;
  readonly createdAt: Date;
}

export function projectCampaignSummaryForRole(
  record: CycleCountCampaignRecord,
  activeRole: "inventory_auditor",
): CampaignSummaryRedacted;
export function projectCampaignSummaryForRole(
  record: CycleCountCampaignRecord,
  activeRole: Exclude<OperationalRole, "inventory_auditor">,
): CampaignSummaryFull;
export function projectCampaignSummaryForRole(
  record: CycleCountCampaignRecord,
  activeRole: OperationalRole,
): CampaignSummaryFull | CampaignSummaryRedacted;
export function projectCampaignSummaryForRole(
  record: CycleCountCampaignRecord,
  activeRole: OperationalRole,
): CampaignSummaryFull | CampaignSummaryRedacted {
  if (activeRole === "inventory_auditor") {
    return {
      id: record.id,
      warehouseId: record.warehouseId,
      displayLabel: record.isSkuScoped ? null : record.title,
      selectionMode: record.selectionMode,
      isSkuScoped: record.isSkuScoped,
      status: record.status,
      totalBinsCount: record.totalBinsCount,
      completedBinsCount: record.completedBinsCount,
      cancelledBinsCount: record.cancelledBinsCount,
      createdAt: record.createdAt,
    };
  }

  return {
    id: record.id,
    warehouseId: record.warehouseId,
    displayLabel: record.title,
    selectionMode: record.selectionMode,
    isSkuScoped: record.isSkuScoped,
    targetZoneId: record.targetZoneId,
    targetAisleFrom: record.targetAisleFrom,
    targetAisleTo: record.targetAisleTo,
    targetSkuIds: record.targetSkuIds,
    status: record.status,
    totalBinsCount: record.totalBinsCount,
    completedBinsCount: record.completedBinsCount,
    cancelledBinsCount: record.cancelledBinsCount,
    createdByUserId: record.createdByUserId,
    completedAt: record.completedAt,
    cancelledAt: record.cancelledAt,
    createdAt: record.createdAt,
  };
}

export function projectCampaignBinForRole(
  record: CycleCountCampaignBinRecord,
  activeRole: OperationalRole,
) {
  if (activeRole === "inventory_auditor") {
    return {
      id: record.id,
      campaignId: record.campaignId,
      binId: record.binId,
      linkStatus: record.linkStatus,
      warehouseTaskId: record.warehouseTaskId,
      discrepancyAdjustmentId: record.discrepancyAdjustmentId,
      isSharedLink: record.isSharedLink,
      settledAt: record.settledAt,
      cancelledAt: record.cancelledAt,
    };
  }

  return {
    id: record.id,
    campaignId: record.campaignId,
    binId: record.binId,
    linkStatus: record.linkStatus,
    warehouseTaskId: record.warehouseTaskId,
    discrepancyAdjustmentId: record.discrepancyAdjustmentId,
    isSharedLink: record.isSharedLink,
    hadAllocatedWarning: record.hadAllocatedWarning,
    hadExpectedWarning: record.hadExpectedWarning,
    settledAt: record.settledAt,
    cancelledAt: record.cancelledAt,
  };
}

export function projectAdjustmentSummaryForRole(
  record: DiscrepancyAdjustmentRecord,
  metrics: { readonly unmatchedCount: number; readonly hasNonZeroVariance: boolean },
  activeRole: OperationalRole,
) {
  if (activeRole === "inventory_auditor") {
    return {
      id: record.id,
      warehouseId: record.warehouseId,
      binId: record.binId,
      warehouseTaskId: record.warehouseTaskId,
      attemptNumber: record.attemptNumber,
      status: record.status,
      countedAt: record.countedAt,
      resolvedAt: record.resolvedAt,
      createdAt: record.createdAt,
    };
  }

  return {
    id: record.id,
    warehouseId: record.warehouseId,
    binId: record.binId,
    warehouseTaskId: record.warehouseTaskId,
    attemptNumber: record.attemptNumber,
    status: record.status,
    countedByUserId: record.countedByUserId,
    countedAt: record.countedAt,
    confirmedEmptyBin: record.confirmedEmptyBin,
    priorBalanceViewedFlag: record.priorBalanceViewedFlag,
    priorBalanceViewedAt: record.priorBalanceViewedAt,
    sameAuditorRecountBadge: record.sameAuditorRecountBadge,
    defaultQuarantineBinId: record.defaultQuarantineBinId,
    resolvedByUserId: record.resolvedByUserId,
    resolvedAt: record.resolvedAt,
    approvalReasonCode: record.approvalReasonCode,
    selfApprovalBadge: record.selfApprovalBadge,
    selfApprovalReasonCode: record.selfApprovalReasonCode,
    selfApprovalExplanation: record.selfApprovalExplanation,
    rejectionReasonCode: record.rejectionReasonCode,
    rejectionReasonExplanation: record.rejectionReasonExplanation,
    nextRecountTaskId: record.nextRecountTaskId,
    unmatchedCount: metrics.unmatchedCount,
    hasNonZeroVariance: metrics.hasNonZeroVariance,
    createdAt: record.createdAt,
  };
}

export interface AdjustmentDetailRedacted {
  readonly id: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly warehouseTaskId: string;
  readonly attemptNumber: number;
  readonly status: string;
  readonly countedAt: Date;
  readonly resolvedAt: Date | null;
  readonly confirmedEmptyBin: boolean;
  readonly submittedLines: readonly {
    readonly id: string;
    readonly skuId: string;
    readonly batchId: string | null;
    readonly qualityStatus: string;
    readonly countedQuantity: number;
  }[];
  readonly unmatchedFindings: readonly {
    readonly id: string;
    readonly findingKind: string;
    readonly scannedSkuCode: string | null;
    readonly scannedBatchCode: string | null;
    readonly quantity: number;
    readonly note: string | null;
  }[];
}

export interface AdjustmentDetailFull {
  readonly id: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly warehouseTaskId: string;
  readonly attemptNumber: number;
  readonly status: string;
  readonly countedByUserId: string;
  readonly countedAt: Date;
  readonly confirmedEmptyBin: boolean;
  readonly priorBalanceViewedFlag: boolean;
  readonly priorBalanceViewedAt: Date | null;
  readonly sameAuditorRecountBadge: boolean;
  readonly defaultQuarantineBinId: string | null;
  readonly resolvedByUserId: string | null;
  readonly resolvedAt: Date | null;
  readonly approvalReasonCode: string | null;
  readonly selfApprovalBadge: string | null;
  readonly selfApprovalReasonCode: string | null;
  readonly selfApprovalExplanation: string | null;
  readonly rejectionReasonCode: string | null;
  readonly rejectionReasonExplanation: string | null;
  readonly nextRecountTaskId: string | null;
  readonly staticBinWarning?: boolean;
  readonly weightLimitWarning?: boolean;
  readonly lines: readonly DiscrepancyAdjustmentLineRecord[];
  readonly unmatchedFindings: readonly UnmatchedFindingRecord[];
}

export function projectAdjustmentDetailForRole(
  record: DiscrepancyAdjustmentRecord,
  lines: readonly DiscrepancyAdjustmentLineRecord[],
  findings: readonly UnmatchedFindingRecord[],
  activeRole: "inventory_auditor",
): AdjustmentDetailRedacted;
export function projectAdjustmentDetailForRole(
  record: DiscrepancyAdjustmentRecord,
  lines: readonly DiscrepancyAdjustmentLineRecord[],
  findings: readonly UnmatchedFindingRecord[],
  activeRole: Exclude<OperationalRole, "inventory_auditor">,
): AdjustmentDetailFull;
export function projectAdjustmentDetailForRole(
  record: DiscrepancyAdjustmentRecord,
  lines: readonly DiscrepancyAdjustmentLineRecord[],
  findings: readonly UnmatchedFindingRecord[],
  activeRole: OperationalRole,
): AdjustmentDetailRedacted | AdjustmentDetailFull;
export function projectAdjustmentDetailForRole(
  record: DiscrepancyAdjustmentRecord,
  lines: readonly DiscrepancyAdjustmentLineRecord[],
  findings: readonly UnmatchedFindingRecord[],
  activeRole: OperationalRole,
): AdjustmentDetailRedacted | AdjustmentDetailFull {
  if (activeRole === "inventory_auditor") {
    return {
      id: record.id,
      warehouseId: record.warehouseId,
      binId: record.binId,
      warehouseTaskId: record.warehouseTaskId,
      attemptNumber: record.attemptNumber,
      status: record.status,
      countedAt: record.countedAt,
      resolvedAt: record.resolvedAt,
      confirmedEmptyBin: record.confirmedEmptyBin,
      submittedLines: lines
        .filter((line) => line.countedQuantity >= 1)
        .map((line) => ({
          id: line.id,
          skuId: line.skuId,
          batchId: line.batchId,
          qualityStatus: line.qualityStatus,
          countedQuantity: line.countedQuantity,
        })),
      unmatchedFindings: findings.map((finding) => ({
        id: finding.id,
        findingKind: finding.findingKind,
        scannedSkuCode: finding.scannedSkuCode,
        scannedBatchCode: finding.scannedBatchCode,
        quantity: finding.quantity,
        note: finding.note,
      })),
    };
  }

  return {
    id: record.id,
    warehouseId: record.warehouseId,
    binId: record.binId,
    warehouseTaskId: record.warehouseTaskId,
    attemptNumber: record.attemptNumber,
    status: record.status,
    countedByUserId: record.countedByUserId,
    countedAt: record.countedAt,
    confirmedEmptyBin: record.confirmedEmptyBin,
    priorBalanceViewedFlag: record.priorBalanceViewedFlag,
    priorBalanceViewedAt: record.priorBalanceViewedAt,
    sameAuditorRecountBadge: record.sameAuditorRecountBadge,
    defaultQuarantineBinId: record.defaultQuarantineBinId,
    resolvedByUserId: record.resolvedByUserId,
    resolvedAt: record.resolvedAt,
    approvalReasonCode: record.approvalReasonCode,
    selfApprovalBadge: record.selfApprovalBadge,
    selfApprovalReasonCode: record.selfApprovalReasonCode,
    selfApprovalExplanation: record.selfApprovalExplanation,
    rejectionReasonCode: record.rejectionReasonCode,
    rejectionReasonExplanation: record.rejectionReasonExplanation,
    nextRecountTaskId: record.nextRecountTaskId,
    lines,
    unmatchedFindings: findings,
  };
}

export class AuditQueryRepository {
  async listCampaigns(input: {
    readonly warehouseId: string;
    readonly activeRole: OperationalRole;
    readonly status?: string | null;
    readonly skuId?: string | null;
    readonly search?: string | null;
    readonly after?: string | null;
    readonly limit?: number;
  }): Promise<AuditCursorPage<CampaignSummaryFull | CampaignSummaryRedacted>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(input.limit ?? 25, 100));
    const cursor = decodeAuditCursor(input.after);
    const filterMeta = buildCampaignQueryFilters({
      activeRole: input.activeRole,
      search: input.search,
      skuId: input.skuId,
    });

    const conditions = [eq(cycleCountCampaigns.warehouseId, input.warehouseId)];
    if (input.status) {
      conditions.push(eq(cycleCountCampaigns.status, input.status));
    }
    if (filterMeta.effectiveSkuId) {
      conditions.push(sql`${filterMeta.effectiveSkuId} = ANY(${cycleCountCampaigns.targetSkuIds})`);
    }
    if (input.search?.trim()) {
      const pattern = `%${input.search.trim()}%`;
      if (filterMeta.allowTitleSearchOnSkuScoped) {
        conditions.push(ilike(cycleCountCampaigns.title, pattern));
      } else {
        const nonSkuTitleMatch = and(
          eq(cycleCountCampaigns.isSkuScoped, false),
          ilike(cycleCountCampaigns.title, pattern),
        );
        if (nonSkuTitleMatch) {
          conditions.push(nonSkuTitleMatch);
        }
      }
    }
    if (cursor) {
      const cursorCondition = or(
        lt(cycleCountCampaigns.createdAt, cursor.createdAt),
        and(
          eq(cycleCountCampaigns.createdAt, cursor.createdAt),
          lt(cycleCountCampaigns.id, cursor.id),
        ),
      );
      if (cursorCondition) {
        conditions.push(cursorCondition);
      }
    }

    const rows = await database
      .select()
      .from(cycleCountCampaigns)
      .where(and(...conditions))
      .orderBy(desc(cycleCountCampaigns.createdAt), desc(cycleCountCampaigns.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];

    return {
      items: sliced.map((row) => projectCampaignSummaryForRole(row, input.activeRole)),
      hasNext,
      hasPrev: Boolean(cursor),
      nextCursor:
        hasNext && last ? encodeAuditCursor({ createdAt: last.createdAt, id: last.id }) : null,
    };
  }

  async getCampaignDetail(input: {
    readonly warehouseId: string;
    readonly campaignId: string;
    readonly activeRole: OperationalRole;
  }) {
    const database = getDatabase();
    const rows = await database
      .select()
      .from(cycleCountCampaigns)
      .where(
        and(
          eq(cycleCountCampaigns.warehouseId, input.warehouseId),
          eq(cycleCountCampaigns.id, input.campaignId),
        ),
      )
      .limit(1);
    const campaign = rows[0];
    if (!campaign) {
      return null;
    }

    const binRows = await database
      .select()
      .from(cycleCountCampaignBins)
      .where(
        and(
          eq(cycleCountCampaignBins.warehouseId, input.warehouseId),
          eq(cycleCountCampaignBins.campaignId, input.campaignId),
        ),
      );

    return {
      campaign: projectCampaignSummaryForRole(campaign, input.activeRole),
      bins: binRows.map((row) => projectCampaignBinForRole(row, input.activeRole)),
    };
  }

  async listAdjustments(input: {
    readonly warehouseId: string;
    readonly activeRole: OperationalRole;
    readonly status?: string | null;
    readonly binId?: string | null;
    readonly after?: string | null;
    readonly limit?: number;
  }) {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(input.limit ?? 25, 100));
    const cursor = decodeAuditCursor(input.after);
    const conditions = [eq(discrepancyAdjustments.warehouseId, input.warehouseId)];

    if (input.status) {
      conditions.push(eq(discrepancyAdjustments.status, input.status));
    }
    if (input.binId) {
      conditions.push(eq(discrepancyAdjustments.binId, input.binId));
    }
    if (cursor) {
      const cursorCondition = or(
        lt(discrepancyAdjustments.createdAt, cursor.createdAt),
        and(
          eq(discrepancyAdjustments.createdAt, cursor.createdAt),
          lt(discrepancyAdjustments.id, cursor.id),
        ),
      );
      if (cursorCondition) {
        conditions.push(cursorCondition);
      }
    }

    const rows = await database
      .select()
      .from(discrepancyAdjustments)
      .where(and(...conditions))
      .orderBy(desc(discrepancyAdjustments.createdAt), desc(discrepancyAdjustments.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];

    const items = await Promise.all(
      sliced.map(async (row) => {
        if (input.activeRole === "inventory_auditor") {
          return projectAdjustmentSummaryForRole(
            row,
            { unmatchedCount: 0, hasNonZeroVariance: false },
            input.activeRole,
          );
        }
        const [unmatchedRows, varianceRows] = await Promise.all([
          database
            .select({ total: sql<number>`count(*)::int` })
            .from(unmatchedFindings)
            .where(
              and(
                eq(unmatchedFindings.warehouseId, input.warehouseId),
                eq(unmatchedFindings.discrepancyAdjustmentId, row.id),
              ),
            ),
          database
            .select({ total: sql<number>`count(*)::int` })
            .from(discrepancyAdjustmentLines)
            .where(
              and(
                eq(discrepancyAdjustmentLines.warehouseId, input.warehouseId),
                eq(discrepancyAdjustmentLines.discrepancyAdjustmentId, row.id),
                sql`${discrepancyAdjustmentLines.varianceQuantity} <> 0`,
              ),
            ),
        ]);

        return projectAdjustmentSummaryForRole(
          row,
          {
            unmatchedCount: Number(unmatchedRows[0]?.total ?? 0),
            hasNonZeroVariance: Number(varianceRows[0]?.total ?? 0) > 0,
          },
          input.activeRole,
        );
      }),
    );

    return {
      items,
      hasNext,
      hasPrev: Boolean(cursor),
      nextCursor:
        hasNext && last ? encodeAuditCursor({ createdAt: last.createdAt, id: last.id }) : null,
    };
  }

  async getAdjustmentDetail(input: {
    readonly warehouseId: string;
    readonly adjustmentId: string;
    readonly activeRole: OperationalRole;
  }) {
    const database = getDatabase();
    const rows = await database
      .select()
      .from(discrepancyAdjustments)
      .where(
        and(
          eq(discrepancyAdjustments.warehouseId, input.warehouseId),
          eq(discrepancyAdjustments.id, input.adjustmentId),
        ),
      )
      .limit(1);
    const adjustment = rows[0];
    if (!adjustment) {
      return null;
    }

    const [lines, findings] = await Promise.all([
      database
        .select()
        .from(discrepancyAdjustmentLines)
        .where(
          and(
            eq(discrepancyAdjustmentLines.warehouseId, input.warehouseId),
            eq(discrepancyAdjustmentLines.discrepancyAdjustmentId, adjustment.id),
          ),
        ),
      database
        .select()
        .from(unmatchedFindings)
        .where(
          and(
            eq(unmatchedFindings.warehouseId, input.warehouseId),
            eq(unmatchedFindings.discrepancyAdjustmentId, adjustment.id),
          ),
        ),
    ]);

    return projectAdjustmentDetailForRole(adjustment, lines, findings, input.activeRole);
  }

  async listActiveQuarantineBinOptions(warehouseId: string) {
    const database = getDatabase();
    return database
      .select({
        id: bins.id,
        canonicalAddress: bins.canonicalAddress,
        zoneId: bins.zoneId,
      })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(
        and(
          eq(bins.warehouseId, warehouseId),
          eq(zones.zoneType, "quarantine"),
          eq(bins.isActive, true),
          eq(bins.isFrozen, false),
        ),
      );
  }

  async getBlindRecountAssignedBin(
    warehouseId: string,
    taskId: string,
  ): Promise<{ readonly binId: string; readonly canonicalAddress: string } | null> {
    const database = getDatabase();
    const rows = await database
      .select({
        binId: warehouseTasks.sourceBinId,
        canonicalAddress: bins.canonicalAddress,
      })
      .from(warehouseTasks)
      .innerJoin(
        bins,
        and(
          eq(bins.warehouseId, warehouseTasks.warehouseId),
          eq(bins.id, warehouseTasks.sourceBinId),
        ),
      )
      .where(
        and(
          eq(warehouseTasks.warehouseId, warehouseId),
          eq(warehouseTasks.id, taskId),
          eq(warehouseTasks.taskType, "blind_recount"),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (!row?.binId) {
      return null;
    }
    return { binId: row.binId, canonicalAddress: row.canonicalAddress };
  }

  async listSimulateScanCatalog(
    warehouseId: string,
    options?: {
      readonly search?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    },
  ): Promise<
    AuditCursorPage<{
      readonly id: string;
      readonly skuCode: string;
      readonly name: string;
      readonly baseUom: string;
      readonly barcode: string | null;
      readonly trackBatches: boolean;
      readonly requiresExpiry: boolean;
      readonly packagings: readonly {
        readonly id: string;
        readonly name: string;
        readonly baseUomMultiplier: number;
      }[];
    }>
  > {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(options?.limit ?? 50, 100));
    const conditions = [eq(skus.warehouseId, warehouseId), eq(skus.isActive, true)];
    if (options?.search?.trim()) {
      const pattern = `%${options.search.trim()}%`;
      const searchCond = or(
        ilike(skus.skuCode, pattern),
        ilike(skus.name, pattern),
        ilike(skus.barcode, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }
    if (options?.after) {
      conditions.push(gt(skus.id, options.after));
    }
    const rows = await database
      .select({
        id: skus.id,
        skuCode: skus.skuCode,
        name: skus.name,
        baseUom: skus.baseUom,
        barcode: skus.barcode,
        trackBatches: skus.trackBatches,
        requiresExpiry: skus.requiresExpiry,
      })
      .from(skus)
      .where(and(...conditions))
      .orderBy(asc(skus.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];

    const skuIds = sliced.map((row) => row.id);
    const packagingRows =
      skuIds.length > 0
        ? await database
            .select({
              id: skuPackaging.id,
              skuId: skuPackaging.skuId,
              name: skuPackaging.tierName,
              baseUomMultiplier: skuPackaging.baseUomMultiplier,
            })
            .from(skuPackaging)
            .where(
              and(
                eq(skuPackaging.warehouseId, warehouseId),
                inArray(skuPackaging.skuId, skuIds),
                eq(skuPackaging.isActive, true),
              ),
            )
            .orderBy(asc(skuPackaging.baseUomMultiplier), asc(skuPackaging.id))
        : [];

    return {
      items: attachPackagingsToSimulateScanCatalog(sliced, packagingRows),
      hasNext,
      hasPrev: Boolean(options?.after),
      nextCursor: hasNext && last ? last.id : null,
    };
  }
}

export function attachPackagingsToSimulateScanCatalog<
  TSku extends {
    readonly id: string;
    readonly skuCode: string;
    readonly name: string;
    readonly baseUom: string;
    readonly barcode: string | null;
    readonly trackBatches: boolean;
    readonly requiresExpiry: boolean;
  },
>(
  skuRows: readonly TSku[],
  packagingRows: readonly {
    readonly id: string;
    readonly skuId: string;
    readonly name: string;
    readonly baseUomMultiplier: number;
  }[],
): readonly (TSku & {
  readonly packagings: readonly {
    readonly id: string;
    readonly name: string;
    readonly baseUomMultiplier: number;
  }[];
})[] {
  const bySkuId = new Map<
    string,
    { readonly id: string; readonly name: string; readonly baseUomMultiplier: number }[]
  >();
  for (const packaging of packagingRows) {
    const existing = bySkuId.get(packaging.skuId);
    const entry = {
      id: packaging.id,
      name: packaging.name,
      baseUomMultiplier: packaging.baseUomMultiplier,
    };
    if (existing) {
      existing.push(entry);
    } else {
      bySkuId.set(packaging.skuId, [entry]);
    }
  }
  return skuRows.map((sku) => ({
    ...sku,
    packagings: bySkuId.get(sku.id) ?? [],
  }));
}
