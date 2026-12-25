import { describe, expect, it, vi } from "vitest";
import { createAnalyticsUseCases } from "./analytics-use-cases";
import type { AnalyticsPorts, AnalyticsWarehouseMembership } from "./ports";

function makePorts(
  membershipOverride: Partial<AnalyticsWarehouseMembership> | null = {},
  overrides: Partial<AnalyticsPorts> = {},
): AnalyticsPorts {
  const now = new Date("2026-12-25T12:00:00.000Z");
  const defaultMembership: AnalyticsWarehouseMembership = {
    warehouseId: "01950000-0000-7000-8000-000000000010",
    userId: "01950000-0000-7000-8000-000000000002",
    activeRole: "warehouse_manager",
    isOwner: true,
    isSandbox: true,
    timezone: "Europe/Kyiv",
    sandboxSeededAt: new Date("2026-12-01T12:00:00.000Z"),
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    ...membershipOverride,
  };

  return {
    now: () => now,
    findMembership: vi
      .fn()
      .mockResolvedValue(membershipOverride === null ? null : defaultMembership),
    recordManagementBalanceView: vi.fn().mockResolvedValue(undefined),
    readOverviewData: vi.fn().mockResolvedValue({
      activeTaskCounts: [{ taskType: "putaway", status: "queued", count: 2 }],
      asnProgressCounts: [{ status: "expected", count: 1 }],
      outboundProgressCounts: [{ status: "allocated", count: 1 }],
      stockedActiveSkusCount: 24,
      stockedActiveBinsCount: 18,
      frozenBinsCount: 2,
      shortPickFreezeCount: 1,
      frozenBinReasons: [
        {
          binId: "b1",
          canonicalAddress: "STG-01-02-1-A",
          holdOrigin: "short_pick",
          reason: "short_pick_recount",
        },
      ],
      outboundShortageAlertsCount: 1,
      pendingAdjustmentsCount: 1,
      floorQueues: {
        draftExpectedDiscrepancyAsns: 2,
        newAllocatedOrders: 2,
        unassignedTasks: 1,
        expectedInReceivingAsns: 2,
        dockTasks: 1,
        openPutawayTasks: 1,
        openPutbackTasks: 0,
        openPickTasks: 1,
        needsTargetBinCount: 0,
        pickedOrdersAwaitingCheck: 0,
        checkedOrdersAwaitingPack: 1,
        packedOrdersAwaitingLoad: 1,
      },
      activeTaskOrCart: {
        hasActiveWork: false,
        taskId: null,
        taskType: null,
        status: null,
        cartItemCount: 0,
      },
      auditorQueues: {
        queuedCount: 1,
        inProgressByMeCount: 1,
        activeRecountTaskId: "task-recount-1",
      },
    }),
    consumeManualRefreshCooldown: vi.fn().mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    }),
    readDashboardData: vi.fn().mockResolvedValue({
      availableUoms: [
        { baseUom: "piece", activeSkuCount: 18 },
        { baseUom: "gram", activeSkuCount: 6 },
      ],
      earliestRecordAt: new Date("2026-12-10T12:00:00.000Z"),
      storageZones: [
        {
          zoneId: "z1",
          zoneCode: "STG",
          zoneName: "Storage",
          activeBinsCount: 24,
          occupiedBinsCount: 18,
          frozenBinsCount: 2,
        },
      ],
      dispatchedBySku: [
        { skuId: "s1", skuCode: "SBX-001", skuName: "Unit 1", shippedQuantity: 50 },
      ],
      zeroVolumeActiveSkusCount: 17,
      deadStockCandidates: [],
      dailyFlowBuckets: [
        {
          day: "2026-12-24",
          inboundQuantity: 30,
          outboundQuantity: 10,
          returnToSupplierQuantity: 0,
        },
      ],
      checkerDiscrepancyLinesCount: 1,
      distinctShortPickFreezeCount: 1,
      cycleCountStats: {
        completedTasksCount: 2,
        accurateTasksCount: 1,
        pendingReviewCount: 1,
        selfApprovedCount: 2,
      },
      adjustmentTotals: [
        {
          reasonCode: "quarantine_scrap",
          movementKind: "adjustment",
          isLoss: true,
          quantity: 5,
        },
      ],
    }),
    ...overrides,
  };
}

describe("T12: analytics Overview and Analytical Dashboard use-cases", () => {
  const warehouseId = "01950000-0000-7000-8000-000000000010";
  const userId = "01950000-0000-7000-8000-000000000002";

  it("hides warehouse from non-members (404) and strictly redacts Inventory Auditor & floor roles", async () => {
    const nonMember = await createAnalyticsUseCases(makePorts(null)).getOperationalOverview(
      warehouseId,
      userId,
    );
    expect(nonMember.ok).toBe(false);
    if (!nonMember.ok) expect(nonMember.error.code).toBe("NOT_FOUND");

    const auditorPorts = makePorts({ activeRole: "inventory_auditor" });
    const auditorRes = await createAnalyticsUseCases(auditorPorts).getOperationalOverview(
      warehouseId,
      userId,
    );
    expect(auditorRes.ok).toBe(true);
    if (auditorRes.ok) {
      expect(auditorRes.value.viewKind).toBe("auditor");
      const keys = Object.keys(auditorRes.value);
      expect(keys.sort()).toEqual([
        "activeRecountTaskId",
        "activeRole",
        "blindRecountQueues",
        "generatedAt",
        "viewKind",
        "warehouseId",
      ]);
    }
    expect(auditorPorts.recordManagementBalanceView).not.toHaveBeenCalled();

    for (const floorRole of [
      "wms_operator",
      "receiver",
      "picker",
      "checker",
      "packer",
      "loader",
    ] as const) {
      const floorPorts = makePorts({ activeRole: floorRole });
      const floorRes = await createAnalyticsUseCases(floorPorts).getOperationalOverview(
        warehouseId,
        userId,
      );
      expect(floorRes.ok).toBe(true);
      if (floorRes.ok) {
        expect(floorRes.value.viewKind).toBe("floor");
        expect("stockedActiveSkusCount" in floorRes.value).toBe(false);
        expect("pendingAdjustmentsCount" in floorRes.value).toBe(false);
      }
      expect(floorPorts.recordManagementBalanceView).not.toHaveBeenCalled();
    }
  });

  it("returns management Overview with role-scoped quickActions and logs balance view", async () => {
    const mgrPorts = makePorts({ activeRole: "warehouse_manager", isOwner: true });
    const mgrRes = await createAnalyticsUseCases(mgrPorts).getOperationalOverview(
      warehouseId,
      userId,
    );
    expect(mgrRes.ok).toBe(true);
    if (mgrRes.ok && mgrRes.value.viewKind === "management") {
      expect(mgrRes.value.showSandboxAgeNudge).toBe(true);
      expect(mgrRes.value.allowedQuickActions).toContain("launch_cycle_count");
      expect(mgrRes.value.allowedQuickActions).not.toContain("manage_staff");
    }
    expect(mgrPorts.recordManagementBalanceView).toHaveBeenCalledTimes(1);

    const adminPorts = makePorts({ activeRole: "system_administrator", isOwner: false });
    const adminRes = await createAnalyticsUseCases(adminPorts).getOperationalOverview(
      warehouseId,
      userId,
    );
    expect(adminRes.ok).toBe(true);
    if (adminRes.ok && adminRes.value.viewKind === "management") {
      expect(adminRes.value.showSandboxAgeNudge).toBe(false);
      expect(adminRes.value.allowedQuickActions).toContain("manage_staff");
      expect(adminRes.value.allowedQuickActions).not.toContain("launch_cycle_count");
    }
  });

  it("enforces management role, strict filters, and 5 s manual refresh cooldown on Analytical Dashboard", async () => {
    const nonMgmt = await createAnalyticsUseCases(
      makePorts({ activeRole: "inventory_auditor" }),
    ).getAnalyticalDashboard(warehouseId, userId, {});
    expect(nonMgmt.ok).toBe(false);
    if (!nonMgmt.ok) {
      expect(nonMgmt.error.code).toBe("FORBIDDEN");
      expect(nonMgmt.error.details?.reason).toBe("analytics.management_role_required");
    }

    const badFilter = await createAnalyticsUseCases(makePorts()).getAnalyticalDashboard(
      warehouseId,
      userId,
      { periodDays: 14 },
    );
    expect(badFilter.ok).toBe(false);
    if (!badFilter.ok) {
      expect(badFilter.error.code).toBe("VALIDATION_ERROR");
      expect(badFilter.error.details?.reason).toBe("analytics.unsupported_filter");
    }

    const cooledPorts = makePorts(
      {},
      {
        consumeManualRefreshCooldown: vi.fn().mockResolvedValue({
          allowed: false,
          retryAfterSeconds: 4,
        }),
      },
    );
    const cooledRes = await createAnalyticsUseCases(cooledPorts).getAnalyticalDashboard(
      warehouseId,
      userId,
      { refresh: true },
    );
    expect(cooledRes.ok).toBe(false);
    if (!cooledRes.ok) {
      expect(cooledRes.error.code).toBe("RATE_LIMITED");
      expect(cooledRes.error.details?.reason).toBe("analytics.refresh_cooldown_active");
    }

    const normalPorts = makePorts();
    const okRes = await createAnalyticsUseCases(normalPorts).getAnalyticalDashboard(
      warehouseId,
      userId,
      { periodDays: 30, deadStockDays: 30, refresh: false },
    );
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.value.filters.baseUom).toBe("piece");
      expect(okRes.value.history.isShortHistory).toBe(true);
      expect(okRes.value.abcClassification.hasShippedVolume).toBe(true);
    }
    expect(normalPorts.consumeManualRefreshCooldown).not.toHaveBeenCalled();
    expect(normalPorts.recordManagementBalanceView).toHaveBeenCalledTimes(1);
  });
});
