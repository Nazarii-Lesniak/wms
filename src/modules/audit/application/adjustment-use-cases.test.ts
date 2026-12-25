import { describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";
import {
  buildCycleCountCampaign,
  buildCycleCountCampaignBin,
  buildDiscrepancyAdjustment,
  buildDiscrepancyAdjustmentLine,
  buildUnmatchedFinding,
} from "../testing/fixtures";
import { createAdjustmentAndHoldUseCases } from "./adjustment-use-cases";
import type { AuditPorts } from "./ports";
import { createAuditQueries } from "./queries";

function buildAdjustmentFakePorts(overrides: Partial<AuditPorts> = {}): AuditPorts {
  const adjustment = buildDiscrepancyAdjustment({
    countedByUserId: "usr-auditor",
  });
  const line = buildDiscrepancyAdjustmentLine({
    expectedQuantity: 5,
    countedQuantity: 3,
    varianceQuantity: -2,
    outcomeTag: "shorted",
  });
  const campaignBin = buildCycleCountCampaignBin({
    discrepancyAdjustmentId: adjustment.id,
  });

  return {
    withTransaction: async (callback) => callback({} as never),
    generateId: () => "01950000-0000-7000-8000-000000000999",
    now: () => new Date("2026-12-24T09:30:00.000Z"),
    consumeWriteRateLimit: vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 60 }),
    warehouses: {
      requireActiveMembership: vi.fn().mockResolvedValue(
        ok({
          warehouseId: "wh-1",
          userId: "usr-manager",
          activeRole: "warehouse_manager",
          isSandbox: false,
          timezone: "Europe/Kyiv",
          isOwner: false,
          grantedRoles: ["warehouse_manager"],
        }),
      ),
      lockWarehouseInTx: vi.fn().mockResolvedValue({ id: "wh-1", isSandbox: false }),
      countOtherActiveRoleHoldersInTx: vi.fn().mockResolvedValue(0),
    },
    topology: {
      resolveStorageBinsForCampaignInTx: vi.fn().mockResolvedValue({
        bins: [],
        skippedInactiveBinsCount: 0,
      }),
      lockBinInTx: vi.fn().mockResolvedValue({
        id: "bin-1",
        canonicalAddress: "ST-A1-01-1-A",
        zoneType: "storage",
        isActive: true,
        isFrozen: true,
        storageMode: "dynamic",
        maxWeightKg: null,
      }),
      acquireFreezeHoldInTx: vi.fn().mockResolvedValue({ created: true, holdId: "hold-1" }),
      releaseFreezeHoldsByOriginInTx: vi.fn().mockResolvedValue({ releasedCount: 1 }),
      listBinFreezeHolds: vi.fn().mockResolvedValue([]),
      layerManualFreezeHold: vi.fn().mockResolvedValue(ok({ holdId: "hold-manual-1" })),
      releaseManualFreezeHold: vi.fn().mockResolvedValue(ok({ releasedCount: 1 })),
    },
    tasks: {
      createBlindRecountTaskInTx: vi
        .fn()
        .mockResolvedValue({ id: "task-attempt-2", status: "open" }),
      findActiveBlindRecountForBinInTx: vi.fn().mockResolvedValue(null),
      lockBlindRecountTaskInTx: vi.fn().mockResolvedValue(null),
      claimBlindRecountTaskInTx: vi.fn().mockResolvedValue({
        ok: true,
        taskId: "task-1",
        claimToken: "token-1",
        attemptNumber: 1,
      }),
      completeBlindRecountTaskInTx: vi.fn().mockResolvedValue({ ok: true }),
      cancelOpenCampaignBlindRecountTaskInTx: vi.fn().mockResolvedValue({ ok: true }),
      reclaimBlindRecountTaskInTx: vi.fn().mockResolvedValue({
        ok: true,
        newClaimToken: "token-2",
      }),
      listBlindRecountQueue: vi.fn().mockResolvedValue({
        items: [],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
    },
    inventory: {
      listBinOnHandBaselineInTx: vi.fn().mockResolvedValue([]),
      listActiveStorageBinIdsForSkusInTx: vi.fn().mockResolvedValue([]),
      inspectBinsAllocatedExpectedInTx: vi.fn().mockResolvedValue(new Map()),
      evaluateAuditAdvisoryWarningsInTx: vi.fn().mockResolvedValue({
        staticBinWarning: false,
        weightLimitWarning: false,
      }),
      settleAuditDiscrepancyInTx: vi
        .fn()
        .mockResolvedValue(ok({ ledgerEntryIds: ["le-1", "le-2"] })),
    },
    catalog: {
      resolveCountLineInputInTx: vi.fn().mockResolvedValue(null),
      validateRelinkTargetInTx: vi.fn().mockResolvedValue({ ok: true }),
      inspectBatchSafetyInTx: vi.fn().mockResolvedValue(new Map()),
    },
    campaigns: {
      insertCampaignInTx: vi.fn().mockResolvedValue(buildCycleCountCampaign()),
      insertCampaignBinsInTx: vi.fn().mockResolvedValue([campaignBin]),
      lockCampaignInTx: vi.fn().mockResolvedValue(buildCycleCountCampaign()),
      lockCampaignBinInTx: vi.fn().mockResolvedValue(campaignBin),
      listActiveCampaignLinksForBinsInTx: vi.fn().mockResolvedValue([]),
      listActiveCampaignLinksForTaskInTx: vi.fn().mockResolvedValue([campaignBin]),
      listActiveCampaignLinksForAdjustmentInTx: vi.fn().mockResolvedValue([campaignBin]),
      attachTaskLinksToAdjustmentInTx: vi.fn().mockResolvedValue(undefined),
      advanceAdjustmentLinksToNextRecountInTx: vi.fn().mockResolvedValue(undefined),
      markCampaignBinCompletedInTx: vi.fn().mockResolvedValue(undefined),
      markCampaignBinCancelledOrDetachedInTx: vi.fn().mockResolvedValue(undefined),
      countOtherActiveLinksForTaskInTx: vi.fn().mockResolvedValue(0),
      recomputeCampaignProgressInTx: vi.fn().mockResolvedValue(buildCycleCountCampaign()),
    },
    adjustments: {
      insertAdjustmentInTx: vi.fn().mockResolvedValue(adjustment),
      insertLinesInTx: vi.fn().mockResolvedValue([line]),
      insertUnmatchedFindingsInTx: vi.fn().mockResolvedValue([]),
      lockAdjustmentInTx: vi.fn().mockResolvedValue(adjustment),
      findPendingAdjustmentForBinInTx: vi.fn().mockResolvedValue(adjustment),
      listLinesInTx: vi.fn().mockResolvedValue([line]),
      listFindingsInTx: vi.fn().mockResolvedValue([]),
      lockUnmatchedFindingInTx: vi
        .fn()
        .mockResolvedValue(buildUnmatchedFinding({ linkedSkuId: null })),
      relinkUnmatchedFindingInTx: vi
        .fn()
        .mockResolvedValue(
          buildUnmatchedFinding({ linkedSkuId: "01950000-0000-7000-8000-000000000070" }),
        ),
      approvePendingAdjustmentInTx: vi.fn().mockResolvedValue({
        ...adjustment,
        status: "approved",
      }),
      rejectPendingAdjustmentInTx: vi.fn().mockResolvedValue({
        ...adjustment,
        status: "rejected",
      }),
    },
    balanceViewLogs: {
      upsertLastViewedAt: vi.fn().mockResolvedValue(undefined),
      findLastViewedAtInTx: vi.fn().mockResolvedValue(null),
    },
    queries: {
      listCampaigns: vi.fn().mockResolvedValue({
        items: [],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
      getCampaignDetail: vi.fn().mockResolvedValue(null),
      listAdjustments: vi.fn().mockResolvedValue({
        items: [],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
      getAdjustmentDetail: vi.fn().mockResolvedValue(null),
      listActiveQuarantineBinOptions: vi
        .fn()
        .mockResolvedValue([{ id: "q-bin-1", canonicalAddress: "QR-01-01-1-A", zoneId: "zone-q" }]),
      getBlindRecountAssignedBin: vi.fn().mockResolvedValue({
        binId: "bin-1",
        canonicalAddress: "ST-A1-01-1-A",
      }),
      listSimulateScanCatalog: vi.fn().mockResolvedValue({
        items: [],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
    },
    ...overrides,
  };
}

describe("adjustment-use-cases (T10)", () => {
  it("blocks self-approval in Custom Warehouse when another active supervisor or owner exists", async () => {
    const ports = buildAdjustmentFakePorts({
      warehouses: {
        ...buildAdjustmentFakePorts().warehouses,
        requireActiveMembership: vi.fn().mockResolvedValue(
          ok({
            warehouseId: "wh-1",
            userId: "usr-auditor",
            activeRole: "warehouse_manager",
            isSandbox: false,
            timezone: "Europe/Kyiv",
            isOwner: false,
            grantedRoles: ["warehouse_manager"],
          }),
        ),
        countOtherActiveRoleHoldersInTx: vi.fn().mockResolvedValue(1),
      },
    });
    const useCases = createAdjustmentAndHoldUseCases(ports);
    const result = await useCases.approveDiscrepancyAdjustment({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor",
      adjustmentId: "adj-1",
      input: {},
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("FORBIDDEN");
    }
    expect(ports.inventory.settleAuditDiscrepancyInTx).not.toHaveBeenCalled();
  });

  it("blocks approval when an unmatched finding has not been linked to a catalog SKU", async () => {
    const ports = buildAdjustmentFakePorts({
      adjustments: {
        ...buildAdjustmentFakePorts().adjustments,
        listFindingsInTx: vi.fn().mockResolvedValue([
          buildUnmatchedFinding({
            findingKind: "inactive_or_unlisted_sku",
            linkedSkuId: null,
          }),
        ]),
      },
    });
    const useCases = createAdjustmentAndHoldUseCases(ports);
    const result = await useCases.approveDiscrepancyAdjustment({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      adjustmentId: "adj-1",
      input: {},
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("CONFLICT");
    }
  });

  it("approves discrepancy adjustment atomically, settles via inventory, advances campaigns, and releases audit holds only", async () => {
    const ports = buildAdjustmentFakePorts();
    const useCases = createAdjustmentAndHoldUseCases(ports);
    const result = await useCases.approveDiscrepancyAdjustment({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      adjustmentId: "adj-1",
      input: {},
    });

    expect(result.ok).toBe(true);
    expect(ports.inventory.settleAuditDiscrepancyInTx).toHaveBeenCalledTimes(1);
    expect(ports.topology.releaseFreezeHoldsByOriginInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ origins: ["cycle_count", "short_pick"] }),
    );
    expect(ports.campaigns.markCampaignBinCompletedInTx).toHaveBeenCalledTimes(1);
  });

  it("rejects discrepancy adjustment, keeps bin frozen, and spawns attempt + 1 blind recount task", async () => {
    const ports = buildAdjustmentFakePorts();
    const useCases = createAdjustmentAndHoldUseCases(ports);
    const result = await useCases.rejectDiscrepancyAdjustment({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      adjustmentId: "adj-1",
      input: {
        rejectionReasonCode: "count_suspected_error",
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.nextRecountTaskId).toBe("task-attempt-2");
    }
    expect(ports.tasks.createBlindRecountTaskInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceOrigin: "recount_rejection",
        attemptNumber: 2,
        priorAuditorUserId: "usr-auditor",
      }),
    );
    expect(ports.campaigns.advanceAdjustmentLinksToNextRecountInTx).toHaveBeenCalledTimes(1);
    expect(ports.topology.releaseFreezeHoldsByOriginInTx).not.toHaveBeenCalled();
  });

  it("relinks unmatched finding after validating catalog SKU target", async () => {
    const ports = buildAdjustmentFakePorts();
    const useCases = createAdjustmentAndHoldUseCases(ports);
    const result = await useCases.relinkUnmatchedFinding({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      adjustmentId: "adj-1",
      findingId: "finding-1",
      input: {
        linkedSkuId: "01950000-0000-7000-8000-000000000070",
        linkedBatchId: null,
      },
    });

    expect(result.ok).toBe(true);
    expect(ports.adjustments.relinkUnmatchedFindingInTx).toHaveBeenCalledTimes(1);
  });

  it("delegates manual freeze hold layering and release to topology with warehouse_manager guard", async () => {
    const ports = buildAdjustmentFakePorts();
    const useCases = createAdjustmentAndHoldUseCases(ports);
    const layerResult = await useCases.layerManualFreezeHold({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      binId: "bin-1",
      input: {
        reasonCode: "damaged_rack_safety_hazard",
        note: "Bent upright",
      },
    });
    expect(layerResult.ok).toBe(true);

    const releaseResult = await useCases.releaseManualFreezeHold({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      binId: "bin-1",
      input: {
        mode: "manual_only",
        releaseReasonCode: "issue_resolved_repaired",
      },
    });
    expect(releaseResult.ok).toBe(true);
  });

  it("populates staticBinWarning and weightLimitWarning on getDiscrepancyAdjustment for supervisors and omits them for inventory_auditor (F-16)", async () => {
    const basePorts = buildAdjustmentFakePorts();
    const supervisorPorts = buildAdjustmentFakePorts({
      inventory: {
        ...basePorts.inventory,
        evaluateAuditAdvisoryWarningsInTx: vi.fn().mockResolvedValue({
          staticBinWarning: true,
          weightLimitWarning: true,
        }),
      },
      queries: {
        ...basePorts.queries,
        getAdjustmentDetail: vi.fn().mockResolvedValue({
          id: "adj-1",
          warehouseId: "wh-1",
          binId: "bin-1",
          status: "pending_review",
          lines: [{ id: "line-1", skuId: "sku-1", countedQuantity: 5 }],
          unmatchedFindings: [],
        }),
      },
    });

    const supervisorQueries = createAuditQueries(supervisorPorts);
    const supervisorRes = await supervisorQueries.getDiscrepancyAdjustment({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      adjustmentId: "adj-1",
    });
    expect(supervisorRes.ok).toBe(true);
    if (supervisorRes.ok) {
      expect(supervisorRes.value).toMatchObject({
        staticBinWarning: true,
        weightLimitWarning: true,
      });
    }

    const auditorPorts = buildAdjustmentFakePorts({
      warehouses: {
        ...basePorts.warehouses,
        requireActiveMembership: vi.fn().mockResolvedValue(
          ok({
            warehouseId: "wh-1",
            userId: "usr-auditor",
            activeRole: "inventory_auditor",
            isSandbox: false,
            timezone: "Europe/Kyiv",
            isOwner: false,
            grantedRoles: ["inventory_auditor"],
          }),
        ),
      },
      inventory: {
        ...basePorts.inventory,
        evaluateAuditAdvisoryWarningsInTx: vi.fn().mockResolvedValue({
          staticBinWarning: true,
          weightLimitWarning: true,
        }),
      },
      queries: {
        ...basePorts.queries,
        getAdjustmentDetail: vi.fn().mockResolvedValue({
          id: "adj-1",
          warehouseId: "wh-1",
          binId: "bin-1",
          status: "pending_review",
          submittedLines: [],
          unmatchedFindings: [],
        }),
      },
    });
    const auditorQueries = createAuditQueries(auditorPorts);
    const auditorRes = await auditorQueries.getDiscrepancyAdjustment({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor",
      adjustmentId: "adj-1",
    });
    expect(auditorRes.ok).toBe(true);
    if (auditorRes.ok) {
      expect("staticBinWarning" in (auditorRes.value as Record<string, unknown>)).toBe(false);
      expect("weightLimitWarning" in (auditorRes.value as Record<string, unknown>)).toBe(false);
    }
  });
});
