import { describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";
import {
  buildCycleCountCampaign,
  buildCycleCountCampaignBin,
  buildDiscrepancyAdjustment,
} from "../testing/fixtures";
import { createCampaignAndRecountUseCases } from "./campaign-recount-use-cases";
import type { AuditPorts } from "./ports";
import { createAuditQueries } from "./queries";

function buildFakeAuditPorts(overrides: Partial<AuditPorts> = {}): AuditPorts {
  const campaign = buildCycleCountCampaign();
  const campaignBin = buildCycleCountCampaignBin();

  return {
    withTransaction: async (callback) => callback({} as never),
    generateId: () => "01950000-0000-7000-8000-000000000999",
    now: () => new Date("2026-12-24T09:00:00.000Z"),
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
        bins: [
          {
            id: "bin-1",
            canonicalAddress: "ST-A1-01-1-A",
            zoneType: "storage",
            isActive: true,
          },
        ],
        skippedInactiveBinsCount: 0,
      }),
      lockBinInTx: vi.fn().mockResolvedValue({
        id: "bin-1",
        canonicalAddress: "ST-A1-01-1-A",
        zoneType: "storage",
        isActive: true,
        isFrozen: false,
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
      createBlindRecountTaskInTx: vi.fn().mockResolvedValue({ id: "task-1", status: "open" }),
      findActiveBlindRecountForBinInTx: vi.fn().mockResolvedValue(null),
      lockBlindRecountTaskInTx: vi.fn().mockResolvedValue({
        id: "task-1",
        warehouseId: "wh-1",
        binId: "bin-1",
        status: "open",
        sourceOrigin: "cycle_count_campaign",
        attemptNumber: 1,
        assignedUserId: null,
        claimToken: null,
        priorAuditorUserId: null,
      }),
      claimBlindRecountTaskInTx: vi.fn().mockResolvedValue({
        ok: true,
        taskId: "task-1",
        claimToken: "01950000-0000-7000-8000-000000000888",
        attemptNumber: 1,
      }),
      completeBlindRecountTaskInTx: vi.fn().mockResolvedValue({ ok: true }),
      cancelOpenCampaignBlindRecountTaskInTx: vi.fn().mockResolvedValue({ ok: true }),
      reclaimBlindRecountTaskInTx: vi.fn().mockResolvedValue({
        ok: true,
        newClaimToken: "01950000-0000-7000-8000-000000000777",
      }),
      listBlindRecountQueue: vi.fn().mockResolvedValue({
        items: [],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
    },
    inventory: {
      listBinOnHandBaselineInTx: vi.fn().mockResolvedValue([
        {
          skuId: "sku-1",
          batchId: null,
          qualityStatus: "good",
          onHandQuantity: 5,
        },
      ]),
      listActiveStorageBinIdsForSkusInTx: vi.fn().mockResolvedValue(["bin-1"]),
      inspectBinsAllocatedExpectedInTx: vi
        .fn()
        .mockResolvedValue(new Map([["bin-1", { hasAllocated: true, hasExpected: false }]])),
      evaluateAuditAdvisoryWarningsInTx: vi.fn().mockResolvedValue({
        staticBinWarning: false,
        weightLimitWarning: false,
      }),
      settleAuditDiscrepancyInTx: vi.fn().mockResolvedValue(ok({ ledgerEntryIds: [] })),
    },
    catalog: {
      resolveCountLineInputInTx: vi.fn().mockResolvedValue({
        skuId: "sku-1",
        trackBatches: false,
        packagingMultiplier: 1,
      }),
      validateRelinkTargetInTx: vi.fn().mockResolvedValue({ ok: true }),
    },
    campaigns: {
      insertCampaignInTx: vi.fn().mockResolvedValue(campaign),
      insertCampaignBinsInTx: vi.fn().mockResolvedValue([campaignBin]),
      lockCampaignInTx: vi.fn().mockResolvedValue(campaign),
      lockCampaignBinInTx: vi.fn().mockResolvedValue(campaignBin),
      listActiveCampaignLinksForBinsInTx: vi.fn().mockResolvedValue([]),
      listActiveCampaignLinksForTaskInTx: vi.fn().mockResolvedValue([campaignBin]),
      listActiveCampaignLinksForAdjustmentInTx: vi.fn().mockResolvedValue([campaignBin]),
      attachTaskLinksToAdjustmentInTx: vi.fn().mockResolvedValue(undefined),
      advanceAdjustmentLinksToNextRecountInTx: vi.fn().mockResolvedValue(undefined),
      markCampaignBinCompletedInTx: vi.fn().mockResolvedValue(undefined),
      markCampaignBinCancelledOrDetachedInTx: vi.fn().mockResolvedValue(undefined),
      countOtherActiveLinksForTaskInTx: vi.fn().mockResolvedValue(0),
      recomputeCampaignProgressInTx: vi.fn().mockResolvedValue(campaign),
    },
    adjustments: {
      insertAdjustmentInTx: vi.fn().mockResolvedValue(buildDiscrepancyAdjustment()),
      insertLinesInTx: vi.fn().mockResolvedValue([]),
      insertUnmatchedFindingsInTx: vi.fn().mockResolvedValue([]),
      lockAdjustmentInTx: vi.fn().mockResolvedValue(buildDiscrepancyAdjustment()),
      findPendingAdjustmentForBinInTx: vi.fn().mockResolvedValue(null),
      listLinesInTx: vi.fn().mockResolvedValue([]),
      listFindingsInTx: vi.fn().mockResolvedValue([]),
      lockUnmatchedFindingInTx: vi.fn().mockResolvedValue(null),
      relinkUnmatchedFindingInTx: vi.fn().mockResolvedValue(null),
      approvePendingAdjustmentInTx: vi.fn().mockResolvedValue(null),
      rejectPendingAdjustmentInTx: vi.fn().mockResolvedValue(null),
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
      getCampaignDetail: vi.fn().mockResolvedValue({ campaign, bins: [campaignBin] }),
      listAdjustments: vi.fn().mockResolvedValue({
        items: [],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
      getAdjustmentDetail: vi.fn().mockResolvedValue(null),
      listActiveQuarantineBinOptions: vi.fn().mockResolvedValue([]),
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

describe("campaign-recount-use-cases (T9)", () => {
  it("launches a zone_range campaign, auto-skips inactive bins, warns on allocated, and acquires cycle_count holds", async () => {
    const ports = buildFakeAuditPorts({
      topology: {
        ...buildFakeAuditPorts().topology,
        resolveStorageBinsForCampaignInTx: vi.fn().mockResolvedValue({
          bins: [
            {
              id: "bin-1",
              canonicalAddress: "ST-A1-01-1-A",
              zoneType: "storage",
              isActive: true,
            },
          ],
          skippedInactiveBinsCount: 2,
        }),
      },
    });
    const useCases = createCampaignAndRecountUseCases(ports);
    const result = await useCases.launchCycleCountCampaign({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      input: {
        title: "Zone A sweep",
        selectionMode: "zone_range",
        targetZoneId: "01950000-0000-7000-8000-000000000091",
        targetAisleFrom: "A1",
        targetAisleTo: "A2",
        binIds: [],
        targetSkuIds: [],
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.skippedInactiveBinsCount).toBe(2);
      expect(result.value.allocatedWarningBinIds).toEqual(["bin-1"]);
    }
    expect(ports.topology.acquireFreezeHoldInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ holdOrigin: "cycle_count", binId: "bin-1" }),
    );
  });

  it("rejects sku_union launch when no active storage bin has positive on_hand balance", async () => {
    const ports = buildFakeAuditPorts({
      inventory: {
        ...buildFakeAuditPorts().inventory,
        listActiveStorageBinIdsForSkusInTx: vi.fn().mockResolvedValue([]),
      },
    });
    const useCases = createCampaignAndRecountUseCases(ports);
    const result = await useCases.launchCycleCountCampaign({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      input: {
        title: "Empty SKU union",
        selectionMode: "sku_union",
        binIds: [],
        targetSkuIds: ["01950000-0000-7000-8000-000000000070"],
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("detaches shared campaign bin on cancel without cancelling shared task or releasing its hold", async () => {
    const sharedBin = buildCycleCountCampaignBin({
      isSharedLink: true,
      warehouseTaskId: "task-shared",
    });
    const ports = buildFakeAuditPorts({
      campaigns: {
        ...buildFakeAuditPorts().campaigns,
        lockCampaignBinInTx: vi.fn().mockResolvedValue(sharedBin),
        countOtherActiveLinksForTaskInTx: vi.fn().mockResolvedValue(1),
      },
    });
    const useCases = createCampaignAndRecountUseCases(ports);
    const result = await useCases.cancelCampaignBinCount({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      campaignId: sharedBin.campaignId,
      campaignBinId: sharedBin.id,
    });

    expect(result.ok).toBe(true);
    expect(ports.campaigns.markCampaignBinCancelledOrDetachedInTx).toHaveBeenCalledWith(
      expect.anything(),
      "wh-1",
      sharedBin.id,
      "detached",
      "usr-manager",
      expect.any(Date),
    );
    expect(ports.tasks.cancelOpenCampaignBlindRecountTaskInTx).not.toHaveBeenCalled();
    expect(ports.topology.releaseFreezeHoldsByOriginInTx).not.toHaveBeenCalled();
  });

  it("blocks prior auditor on attempt + 1 in Custom Warehouse when another active auditor or owner exists", async () => {
    const ports = buildFakeAuditPorts({
      warehouses: {
        ...buildFakeAuditPorts().warehouses,
        requireActiveMembership: vi.fn().mockResolvedValue(
          ok({
            warehouseId: "wh-1",
            userId: "usr-auditor-1",
            activeRole: "inventory_auditor",
            isSandbox: false,
            timezone: "Europe/Kyiv",
            isOwner: false,
            grantedRoles: ["inventory_auditor"],
          }),
        ),
        countOtherActiveRoleHoldersInTx: vi.fn().mockResolvedValue(1),
      },
      tasks: {
        ...buildFakeAuditPorts().tasks,
        lockBlindRecountTaskInTx: vi.fn().mockResolvedValue({
          id: "task-2",
          warehouseId: "wh-1",
          binId: "bin-1",
          status: "open",
          sourceOrigin: "recount_rejection",
          attemptNumber: 2,
          assignedUserId: null,
          claimToken: null,
          priorAuditorUserId: "usr-auditor-1",
        }),
      },
    });
    const useCases = createCampaignAndRecountUseCases(ports);
    const result = await useCases.claimBlindRecountTask({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor-1",
      taskId: "task-2",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("FORBIDDEN");
    }
  });

  it("auto-closes blind recount on zero variance and releases only cycle_count and short_pick holds", async () => {
    const ports = buildFakeAuditPorts({
      warehouses: {
        ...buildFakeAuditPorts().warehouses,
        requireActiveMembership: vi.fn().mockResolvedValue(
          ok({
            warehouseId: "wh-1",
            userId: "usr-auditor-1",
            activeRole: "inventory_auditor",
            isSandbox: false,
            timezone: "Europe/Kyiv",
            isOwner: false,
            grantedRoles: ["inventory_auditor"],
          }),
        ),
      },
      tasks: {
        ...buildFakeAuditPorts().tasks,
        lockBlindRecountTaskInTx: vi.fn().mockResolvedValue({
          id: "task-1",
          warehouseId: "wh-1",
          binId: "bin-1",
          status: "in_progress",
          sourceOrigin: "cycle_count_campaign",
          attemptNumber: 1,
          assignedUserId: "usr-auditor-1",
          claimToken: "01950000-0000-7000-8000-000000000888",
          priorAuditorUserId: null,
        }),
      },
    });
    const useCases = createCampaignAndRecountUseCases(ports);
    const result = await useCases.submitBlindCount({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor-1",
      taskId: "task-1",
      input: {
        claimToken: "01950000-0000-7000-8000-000000000888",
        confirmedEmptyBin: false,
        countedLines: [
          {
            skuId: "01950000-0000-7000-8000-000000000070",
            qualityStatus: "good",
            quantity: 5,
          },
        ],
        unmatchedFindings: [],
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.outcome).toBe("zero_variance_closed");
    }
    expect(ports.topology.releaseFreezeHoldsByOriginInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ origins: ["cycle_count", "short_pick"] }),
    );
    expect(ports.adjustments.insertAdjustmentInTx).not.toHaveBeenCalled();
  });

  it("creates pending_review discrepancy adjustment with priorBalanceViewedFlag when omitted expected tuple creates variance", async () => {
    const ports = buildFakeAuditPorts({
      warehouses: {
        ...buildFakeAuditPorts().warehouses,
        requireActiveMembership: vi.fn().mockResolvedValue(
          ok({
            warehouseId: "wh-1",
            userId: "usr-auditor-1",
            activeRole: "inventory_auditor",
            isSandbox: false,
            timezone: "Europe/Kyiv",
            isOwner: false,
            grantedRoles: ["inventory_auditor"],
          }),
        ),
      },
      tasks: {
        ...buildFakeAuditPorts().tasks,
        lockBlindRecountTaskInTx: vi.fn().mockResolvedValue({
          id: "task-1",
          warehouseId: "wh-1",
          binId: "bin-1",
          status: "in_progress",
          sourceOrigin: "cycle_count_campaign",
          attemptNumber: 1,
          assignedUserId: "usr-auditor-1",
          claimToken: "01950000-0000-7000-8000-000000000888",
          priorAuditorUserId: null,
        }),
      },
      balanceViewLogs: {
        upsertLastViewedAt: vi.fn().mockResolvedValue(undefined),
        findLastViewedAtInTx: vi.fn().mockResolvedValue(new Date("2026-12-24T08:30:00.000Z")),
      },
    });
    const useCases = createCampaignAndRecountUseCases(ports);
    const result = await useCases.submitBlindCount({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor-1",
      taskId: "task-1",
      input: {
        claimToken: "01950000-0000-7000-8000-000000000888",
        confirmedEmptyBin: true,
        countedLines: [],
        unmatchedFindings: [],
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.outcome).toBe("pending_review");
    }
    expect(ports.adjustments.insertAdjustmentInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        priorBalanceViewedFlag: true,
        confirmedEmptyBin: true,
      }),
    );
    expect(ports.adjustments.insertLinesInTx).toHaveBeenCalledWith(expect.anything(), [
      expect.objectContaining({
        expectedQuantity: 5,
        countedQuantity: 0,
        varianceQuantity: -5,
        outcomeTag: "missing_in_full",
      }),
    ]);
    expect(ports.topology.releaseFreezeHoldsByOriginInTx).not.toHaveBeenCalled();
  });

  it("upserts prior-view log on getCycleCountCampaign only for non-auditor roles", async () => {
    const ports = buildFakeAuditPorts();
    const queries = createAuditQueries(ports);

    await queries.getCycleCountCampaign({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      campaignId: "camp-1",
    });
    expect(ports.balanceViewLogs.upsertLastViewedAt).toHaveBeenCalledTimes(1);

    const auditorPorts = buildFakeAuditPorts({
      warehouses: {
        ...buildFakeAuditPorts().warehouses,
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
    });
    const auditorQueries = createAuditQueries(auditorPorts);
    await auditorQueries.getCycleCountCampaign({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor",
      campaignId: "camp-1",
    });
    expect(auditorPorts.balanceViewLogs.upsertLastViewedAt).not.toHaveBeenCalled();
  });

  it("forwards callerUserId to listBlindRecountQueue (F-01)", async () => {
    const ports = buildFakeAuditPorts();
    const queries = createAuditQueries(ports);
    await queries.listBlindRecountTasks({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor-42",
      status: "open",
    });
    expect(ports.tasks.listBlindRecountQueue).toHaveBeenCalledWith(
      expect.objectContaining({
        warehouseId: "wh-1",
        callerUserId: "usr-auditor-42",
        status: "open",
      }),
    );
  });

  it("cancels standalone campaign bin by campaignBinId and releases hold on campaignBin.binId (F-04)", async () => {
    const campaignBin = buildCycleCountCampaignBin({
      id: "cb-row-99",
      binId: "bin-actual-7",
      isSharedLink: false,
      warehouseTaskId: "task-open-1",
    });
    const ports = buildFakeAuditPorts({
      campaigns: {
        ...buildFakeAuditPorts().campaigns,
        lockCampaignBinInTx: vi.fn().mockResolvedValue(campaignBin),
      },
    });
    const useCases = createCampaignAndRecountUseCases(ports);
    const result = await useCases.cancelCampaignBinCount({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      campaignId: campaignBin.campaignId,
      campaignBinId: "cb-row-99",
    } as never);

    expect(result.ok).toBe(true);
    expect(ports.campaigns.lockCampaignBinInTx).toHaveBeenCalledWith(
      expect.anything(),
      "wh-1",
      campaignBin.campaignId,
      "cb-row-99",
    );
    expect(ports.topology.releaseFreezeHoldsByOriginInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ binId: "bin-actual-7", origins: ["cycle_count"] }),
    );
  });

  it("enforces inventory_auditor role and returns assignedBin + paginated catalog on simulate-scan-catalog (F-05)", async () => {
    const managerPorts = buildFakeAuditPorts();
    const managerQueries = createAuditQueries(managerPorts);
    const forbidden = await managerQueries.listBlindCountSimulateScanCatalog({
      warehouseId: "wh-1",
      callerUserId: "usr-manager",
      taskId: "task-1",
    } as never);
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.error.code).toBe("FORBIDDEN");
    }

    const auditorPorts = buildFakeAuditPorts({
      warehouses: {
        ...buildFakeAuditPorts().warehouses,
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
      queries: {
        ...buildFakeAuditPorts().queries,
        getBlindRecountAssignedBin: vi.fn().mockResolvedValue({
          binId: "bin-1",
          canonicalAddress: "STG-A-01-1-A",
        }),
        listSimulateScanCatalog: vi.fn().mockResolvedValue({
          items: [
            {
              id: "sku-1",
              skuCode: "SKU-001",
              name: "Widget",
              baseUom: "pcs",
              barcode: "4820000000012",
              trackBatches: false,
              requiresExpiry: false,
            },
          ],
          hasNext: false,
          hasPrev: false,
          nextCursor: null,
        }),
      } as never,
    });
    const auditorQueries = createAuditQueries(auditorPorts);
    const allowed = await auditorQueries.listBlindCountSimulateScanCatalog({
      warehouseId: "wh-1",
      callerUserId: "usr-auditor",
      taskId: "task-1",
    } as never);
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.value).toMatchObject({
        assignedBinId: "bin-1",
        assignedBinBarcode: "STG-A-01-1-A",
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      });
    }
  });
});
