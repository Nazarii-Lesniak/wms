import { describe, expect, it, vi } from "vitest";
import { ANALYTICS_ERROR_REASONS } from "../domain";
import { createAnalyticsUseCases } from "./analytics-use-cases";
import type { AnalyticsPorts, AnalyticsWarehouseMembership } from "./ports";

const WH_ID = "01950000-0000-7000-8000-000000000010";
const USER_ID = "01950000-0000-7000-8000-000000000002";
const ORD_ID = "01950000-0000-7000-8000-000000000101";

function buildPorts(activeRole: string, overrides: Partial<AnalyticsPorts> = {}): AnalyticsPorts {
  const membership: AnalyticsWarehouseMembership = {
    warehouseId: WH_ID,
    userId: USER_ID,
    activeRole,
    isOwner: true,
    isSandbox: true,
    sandboxSeededAt: new Date("2026-12-20T12:00:00.000Z"),
    createdAt: new Date("2026-12-20T12:00:00.000Z"),
  };

  return {
    now: () => new Date("2027-01-01T14:00:00.000Z"),
    findMembership: vi.fn().mockResolvedValue(membership),
    recordManagementBalanceView: vi.fn().mockResolvedValue(undefined),
    readAvailableBaseUoms: vi.fn().mockResolvedValue([]),
    consumeManualRefreshCooldown: vi
      .fn()
      .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 }),
    readDashboardData: vi.fn(),
    readOverviewData: vi.fn().mockResolvedValue({
      activeTaskCounts: [{ taskType: "pick", status: "in_progress", count: 3 }],
      shiftActivity: {
        activeFloorWorkerCount: 2,
        activeCartCount: 1,
        activeTaskCount: 3,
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
        picked: 2,
        checked: 1,
        packed: 1,
        shipped: 3,
        cancelled: 0,
        onHoldCount: 0,
        vipOpenCount: 1,
      },
      stockedActiveSkusCount: 24,
      activeStorageBinCount: 25,
      stockedActiveBinsCount: 18,
      quarantineLotCount: 2,
      frozenBinsCount: 1,
      manualFreezeCount: 1,
      shortPickFreezeCount: 0,
      cycleCountFreezeCount: 0,
      shortPickReasons: [],
      shortageAlerts: {
        openOutboundShortageCount: 0,
        openOutboundDamagedCount: 0,
        shortShippedLast30DaysCount: 0,
      },
      pendingAdjustmentsCount: 1,
      floorQueues: {
        draftAsns: 0,
        expectedAsns: 1,
        inReceivingAsns: 0,
        discrepancyAsns: 0,
        newOrders: 0,
        allocatedOrders: 1,
        unassignedTasks: 1,
        openDockTasks: 0,
        openPutawayTasks: 1,
        openPutbackTasks: 0,
        openPickTasks: 1,
        needsTargetBinCount: 0,
        pickedOrdersAwaitingCheck: 2,
        checkedOrdersAwaitingPack: 1,
        packedOrdersAwaitingLoad: 1,
        checkerCompletedTodayCount: 4,
        packerCompletedTodayCount: 3,
        loaderCompletedTodayCount: 5,
        nextPickedOrders: [
          {
            orderId: ORD_ID,
            orderNumber: "OUT-0001",
            partnerName: "Rozetka",
            isVip: true,
            status: "picked" as const,
            lineCount: 4,
            parcelCount: 0,
            createdAt: "2027-01-01T11:16:00.000Z",
          },
        ],
        nextCheckedOrders: [
          {
            orderId: ORD_ID,
            orderNumber: "OUT-0002",
            partnerName: "Comfy",
            isVip: false,
            status: "checked" as const,
            lineCount: 2,
            parcelCount: 0,
            createdAt: "2027-01-01T11:20:00.000Z",
          },
        ],
        nextPackedOrders: [
          {
            orderId: ORD_ID,
            orderNumber: "OUT-0003",
            partnerName: "Foxtrot",
            isVip: false,
            status: "packed" as const,
            lineCount: 3,
            parcelCount: 2,
            createdAt: "2027-01-01T11:30:00.000Z",
          },
        ],
      },
      activeTaskOrCart: {
        hasActiveWork: false,
        activeTaskId: null,
        activeTaskType: null,
        activeTaskStatus: null,
        cartItemCount: 0,
      },
      auditorQueues: {
        openBlindRecountCount: 2,
        myInProgressRecountTaskId: null,
        myInProgressRecountBinBarcode: null,
        hasActiveWork: false,
        assignedBins: [
          {
            taskId: "01950000-0000-7000-8000-000000000201",
            binId: "01950000-0000-7000-8000-000000000301",
            binBarcode: "STG-01-01-1-A",
            pickSequence: 10,
            status: "open" as const,
          },
        ],
      },
    }),
    findOverviewScanTarget: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

describe("T4: Overview role projections and instant-scan lookup (AC-07..AC-10)", () => {
  it("returns shiftActivity for management roles (AC-07)", async () => {
    const useCases = createAnalyticsUseCases(buildPorts("warehouse_manager"));
    const result = await useCases.getOperationalOverview(WH_ID, USER_ID);
    expect(result.ok).toBe(true);
    if (result.ok && result.value.viewKind === "management") {
      expect(result.value.shiftActivity).toEqual({
        activeFloorWorkerCount: 2,
        activeCartCount: 1,
        activeTaskCount: 3,
      });
    }
  });

  it("returns nextOrders and completedTodayCount for checker, packer, and loader (AC-08)", async () => {
    const checkerRes = await createAnalyticsUseCases(buildPorts("checker")).getOperationalOverview(
      WH_ID,
      USER_ID,
    );
    expect(checkerRes.ok).toBe(true);
    if (
      checkerRes.ok &&
      checkerRes.value.viewKind === "floor" &&
      checkerRes.value.roleQueue.queueRole === "checker"
    ) {
      expect(checkerRes.value.roleQueue.completedTodayCount).toBe(4);
      expect(checkerRes.value.roleQueue.nextOrders).toHaveLength(1);
      expect(checkerRes.value.roleQueue.nextOrders[0]?.orderNumber).toBe("OUT-0001");
    }

    const packerRes = await createAnalyticsUseCases(buildPorts("packer")).getOperationalOverview(
      WH_ID,
      USER_ID,
    );
    expect(packerRes.ok).toBe(true);
    if (
      packerRes.ok &&
      packerRes.value.viewKind === "floor" &&
      packerRes.value.roleQueue.queueRole === "packer"
    ) {
      expect(packerRes.value.roleQueue.completedTodayCount).toBe(3);
      expect(packerRes.value.roleQueue.nextOrders[0]?.orderNumber).toBe("OUT-0002");
    }

    const loaderRes = await createAnalyticsUseCases(buildPorts("loader")).getOperationalOverview(
      WH_ID,
      USER_ID,
    );
    expect(loaderRes.ok).toBe(true);
    if (
      loaderRes.ok &&
      loaderRes.value.viewKind === "floor" &&
      loaderRes.value.roleQueue.queueRole === "loader"
    ) {
      expect(loaderRes.value.roleQueue.completedTodayCount).toBe(5);
      expect(loaderRes.value.roleQueue.nextOrders[0]?.parcelCount).toBe(2);
    }
  });

  it("strictly redacts Inventory Auditor overview while returning blind assignedBins (AC-10)", async () => {
    const auditorRes = await createAnalyticsUseCases(
      buildPorts("inventory_auditor"),
    ).getOperationalOverview(WH_ID, USER_ID);
    expect(auditorRes.ok).toBe(true);
    if (auditorRes.ok && auditorRes.value.viewKind === "auditor") {
      expect(auditorRes.value.recountQueue.assignedBins).toHaveLength(1);
      expect(auditorRes.value.recountQueue.assignedBins[0]?.binBarcode).toBe("STG-01-01-1-A");
      const serialized = JSON.stringify(auditorRes.value);
      expect(serialized).not.toContain("stockSummary");
      expect(serialized).not.toContain("shiftActivity");
      expect(serialized).not.toContain("pendingDiscrepancyAdjustmentCount");
      expect(serialized).not.toContain("shortPick");
      expect(serialized).not.toContain("expectedQuantity");
    }
  });

  it("enforces validation, role-gating, stage matching, and 404 on resolveOverviewScanTarget (AC-08, AC-09)", async () => {
    const emptyRes = await createAnalyticsUseCases(buildPorts("checker")).resolveOverviewScanTarget(
      WH_ID,
      USER_ID,
      "   ",
    );
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.error.code).toBe("VALIDATION_ERROR");
      expect(emptyRes.error.details?.reason).toBe(ANALYTICS_ERROR_REASONS.SCAN_CODE_EMPTY);
    }

    const auditorScan = await createAnalyticsUseCases(
      buildPorts("inventory_auditor"),
    ).resolveOverviewScanTarget(WH_ID, USER_ID, "OUT-0001");
    expect(auditorScan.ok).toBe(false);
    if (!auditorScan.ok) {
      expect(auditorScan.error.code).toBe("FORBIDDEN");
      expect(auditorScan.error.details?.reason).toBe(ANALYTICS_ERROR_REASONS.SCAN_ROLE_NOT_ALLOWED);
    }

    const missScan = await createAnalyticsUseCases(buildPorts("checker")).resolveOverviewScanTarget(
      WH_ID,
      USER_ID,
      "UNKNOWN-999",
    );
    expect(missScan.ok).toBe(false);
    if (!missScan.ok) {
      expect(missScan.error.code).toBe("NOT_FOUND");
      expect(missScan.error.details?.reason).toBe(ANALYTICS_ERROR_REASONS.SCAN_TARGET_NOT_FOUND);
    }

    const checkerMatch = await createAnalyticsUseCases(
      buildPorts("checker", {
        findOverviewScanTarget: vi.fn().mockResolvedValue({
          orderId: ORD_ID,
          orderNumber: "OUT-0001",
        }),
      }),
    ).resolveOverviewScanTarget(WH_ID, USER_ID, "OUT-0001");
    expect(checkerMatch.ok).toBe(true);
    if (checkerMatch.ok) {
      expect(checkerMatch.value).toEqual({
        matched: true,
        orderId: ORD_ID,
        orderNumber: "OUT-0001",
        targetStage: "verify",
        redirectPath: `/w/${WH_ID}/outbound/${ORD_ID}/verify`,
      });
    }
  });
});
