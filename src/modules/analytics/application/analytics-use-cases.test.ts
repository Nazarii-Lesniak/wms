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
    readAvailableBaseUoms: vi.fn().mockResolvedValue([
      { baseUom: "piece", activeSkuCount: 18 },
      { baseUom: "gram", activeSkuCount: 6 },
    ]),
    readOverviewData: vi.fn().mockResolvedValue({
      activeTaskCounts: [{ taskType: "putaway", status: "open", count: 2 }],
      shiftActivity: {
        activeFloorWorkerCount: 1,
        activeCartCount: 1,
        activeTaskCount: 1,
      },
      asnProgressCounts: {
        draft: 0,
        expected: 1,
        inReceiving: 0,
        received: 0,
        discrepancy: 0,
        closed: 0,
        cancelled: 0,
      },
      outboundProgressCounts: {
        new: 0,
        allocated: 1,
        inPicking: 0,
        picked: 0,
        checked: 0,
        packed: 0,
        shipped: 0,
        cancelled: 0,
        onHoldCount: 0,
        vipOpenCount: 1,
      },
      stockedActiveSkusCount: 24,
      activeStorageBinCount: 25,
      stockedActiveBinsCount: 18,
      quarantineLotCount: 2,
      frozenBinsCount: 2,
      manualFreezeCount: 1,
      shortPickFreezeCount: 1,
      cycleCountFreezeCount: 0,
      shortPickReasons: [{ reasonCode: "short_pick_discrepancy", count: 1 }],
      shortageAlerts: {
        openOutboundShortageCount: 1,
        openOutboundDamagedCount: 1,
        shortShippedLast30DaysCount: 0,
      },
      pendingAdjustmentsCount: 1,
      floorQueues: {
        draftAsns: 1,
        expectedAsns: 1,
        inReceivingAsns: 1,
        discrepancyAsns: 0,
        newOrders: 1,
        allocatedOrders: 1,
        unassignedTasks: 1,
        openDockTasks: 1,
        openPutawayTasks: 1,
        openPutbackTasks: 0,
        openPickTasks: 1,
        needsTargetBinCount: 1,
        pickedOrdersAwaitingCheck: 0,
        checkedOrdersAwaitingPack: 1,
        packedOrdersAwaitingLoad: 1,
        checkerCompletedTodayCount: 0,
        packerCompletedTodayCount: 0,
        loaderCompletedTodayCount: 0,
        nextPickedOrders: [],
        nextCheckedOrders: [],
        nextPackedOrders: [],
      },
      activeTaskOrCart: {
        hasActiveWork: true,
        activeTaskId: "task-1",
        activeTaskType: "putaway",
        activeTaskStatus: "in_progress",
        cartItemCount: 2,
      },
      auditorQueues: {
        openBlindRecountCount: 1,
        myInProgressRecountTaskId: "task-recount-1",
        myInProgressRecountBinBarcode: "STG-01-01-1-A",
        hasActiveWork: true,
        assignedBins: [],
      },
    }),
    findOverviewScanTarget: vi.fn().mockResolvedValue(null),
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
          zoneDisplayName: "Storage",
          activeStorageBinCount: 24,
          occupiedStorageBinCount: 18,
          softFrozenBinCount: 2,
        },
      ],
      dispatchedBySku: [
        { skuId: "s1", skuCode: "SBX-001", skuName: "Unit 1", dispatchedQuantity: 50 },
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
      exceptions: {
        checkerDiscrepancyLineCount: 2,
        checkerShortageLineCount: 1,
        checkerDamagedLineCount: 1,
        distinctShortPickFreezeHoldCount: 1,
        activeShortPickFreezeHoldCount: 1,
        resolvedShortPickFreezeHoldCount: 0,
      },
      cycleCountStats: {
        completedTaskCount: 2,
        exactMatchTaskCount: 1,
        unmatchedFindingTaskCount: 0,
        pendingReviewCount: 1,
        excludedCancelledTaskCount: 0,
        excludedRejectedAttemptCount: 1,
      },
      adjustmentTotals: [
        {
          reasonCode: "quarantine_scrap",
          movementKind: "adjustment",
          isLoss: true,
          quantity: 5,
        },
        {
          reasonCode: "opening_balance",
          movementKind: "adjustment",
          isLoss: false,
          quantity: 200,
        },
      ],
      selfApprovals: {
        totalSelfApprovedCount: 1,
        sandboxSelfApprovedCount: 1,
        soleSupervisorSelfApprovedCount: 0,
        records: [
          {
            adjustmentId: "adj-1",
            binCanonicalAddress: "STG-01-01-1-A",
            selfApprovalBadge: "sandbox_self_approved",
            selfApprovalReasonCode: null,
            resolvedAt: "2026-12-22T15:00:00.000Z",
            reviewPath: "/audit/adjustments/adj-1",
          },
        ],
      },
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
        "activeRole",
        "generatedAt",
        "isSandbox",
        "polling",
        "recountQueue",
        "shortcuts",
        "viewKind",
        "warehouseId",
      ]);
      if (auditorRes.value.viewKind === "auditor") {
        expect(auditorRes.value.recountQueue.openBlindRecountCount).toBe(1);
        expect(auditorRes.value.recountQueue.myInProgressRecountBinBarcode).toBe("STG-01-01-1-A");
      }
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
      if (floorRes.ok && floorRes.value.viewKind === "floor") {
        expect("stockSummary" in floorRes.value).toBe(false);
        expect("pendingDiscrepancyAdjustmentCount" in floorRes.value).toBe(false);
        expect(floorRes.value.activeWork.cartItemCount).toBe(2);
      }
      expect(floorPorts.recordManagementBalanceView).not.toHaveBeenCalled();
    }
  });

  it("returns management Overview with role-scoped quickActions, >14 sandboxAgeNotice, and logs balance view", async () => {
    const mgrPorts = makePorts({ activeRole: "warehouse_manager", isOwner: true });
    const mgrRes = await createAnalyticsUseCases(mgrPorts).getOperationalOverview(
      warehouseId,
      userId,
    );
    expect(mgrRes.ok).toBe(true);
    if (mgrRes.ok && mgrRes.value.viewKind === "management") {
      expect(mgrRes.value.sandboxAgeNotice?.ageDays).toBe(24);
      expect(mgrRes.value.quickActions.map((q) => q.key)).toContain("launch_cycle_count");
      expect(mgrRes.value.quickActions.map((q) => q.key)).not.toContain("manage_staff");
    }
    expect(mgrPorts.recordManagementBalanceView).toHaveBeenCalledTimes(1);

    const day14Ports = makePorts({
      activeRole: "warehouse_manager",
      isOwner: true,
      sandboxSeededAt: new Date("2026-12-11T12:00:00.000Z"),
    });
    const day14Res = await createAnalyticsUseCases(day14Ports).getOperationalOverview(
      warehouseId,
      userId,
    );
    expect(day14Res.ok).toBe(true);
    if (day14Res.ok && day14Res.value.viewKind === "management") {
      expect(day14Res.value.sandboxAgeNotice).toBeNull();
    }

    const adminPorts = makePorts({ activeRole: "system_administrator", isOwner: false });
    const adminRes = await createAnalyticsUseCases(adminPorts).getOperationalOverview(
      warehouseId,
      userId,
    );
    expect(adminRes.ok).toBe(true);
    if (adminRes.ok && adminRes.value.viewKind === "management") {
      expect(adminRes.value.sandboxAgeNotice).toBeNull();
      expect(adminRes.value.quickActions.map((q) => q.key)).toContain("manage_staff");
      expect(adminRes.value.quickActions.map((q) => q.key)).not.toContain("launch_cycle_count");
    }
  });

  it("validates filters before cooldown, queries dashboard once on non-default filters, and returns OpenAPI DTOs", async () => {
    const nonMgmt = await createAnalyticsUseCases(
      makePorts({ activeRole: "inventory_auditor" }),
    ).getAnalyticalDashboard(warehouseId, userId, {});
    expect(nonMgmt.ok).toBe(false);
    if (!nonMgmt.ok) {
      expect(nonMgmt.error.code).toBe("FORBIDDEN");
      expect(nonMgmt.error.details?.reason).toBe("analytics.management_role_required");
    }

    const badFilterPorts = makePorts();
    const badFilter = await createAnalyticsUseCases(badFilterPorts).getAnalyticalDashboard(
      warehouseId,
      userId,
      { periodDays: 14, refresh: true },
    );
    expect(badFilter.ok).toBe(false);
    if (!badFilter.ok) {
      expect(badFilter.error.code).toBe("VALIDATION_ERROR");
      expect(badFilter.error.details?.reason).toBe("analytics.unsupported_filter");
      expect(badFilter.error.details?.allowedPeriodDays).toEqual([7, 30, 90]);
      expect(badFilter.error.details?.allowedDeadStockDays).toEqual([30, 60, 90]);
    }
    expect(badFilterPorts.consumeManualRefreshCooldown).not.toHaveBeenCalled();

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
      expect(cooledRes.error.details?.scope).toBe("analytics_manual_refresh");
      expect(cooledRes.error.details?.retryAfterSeconds).toBe(4);
    }

    const nonDefaultPorts = makePorts();
    const okRes = await createAnalyticsUseCases(nonDefaultPorts).getAnalyticalDashboard(
      warehouseId,
      userId,
      { periodDays: 90, deadStockDays: 60, baseUom: "gram", refresh: false },
    );
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.value.polling.enabled).toBe(false);
      expect(okRes.value.filters.selectedBaseUom).toBe("gram");
      expect(okRes.value.history.isShortForPeriod).toBe(true);
      expect(okRes.value.exceptions.nonDoubleCountCaveat).toBe(true);
      expect(okRes.value.selfApprovals.sandboxSelfApprovedCount).toBe(1);
    }
    expect(nonDefaultPorts.readAvailableBaseUoms).toHaveBeenCalledTimes(1);
    expect(nonDefaultPorts.readDashboardData).toHaveBeenCalledTimes(1);
    expect(nonDefaultPorts.consumeManualRefreshCooldown).not.toHaveBeenCalled();
    expect(nonDefaultPorts.recordManagementBalanceView).toHaveBeenCalledTimes(1);
  });
});
