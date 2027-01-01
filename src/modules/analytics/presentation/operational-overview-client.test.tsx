import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loadLocaleMessages } from "@/shared/i18n/load-messages";

const useIdleVisibilityGateMock = vi.fn(() => ({
  isPollingActive: true,
  refetchInterval: 9_000 as number | false,
}));

vi.mock("@/shared/polling", async () => {
  const actual = await vi.importActual<typeof import("@/shared/polling")>("@/shared/polling");
  return {
    ...actual,
    useIdleVisibilityGate: () => useIdleVisibilityGateMock(),
  };
});

import {
  OperationalOverviewClient,
  type OperationalOverviewResponse,
  resolveOverviewRefetchInterval,
} from "../index";

const enMessages = loadLocaleMessages("en") as Record<string, unknown>;

function renderOverview(
  initialData: OperationalOverviewResponse,
  sandboxResetSlot?: React.ReactNode,
) {
  const queryClient = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <OperationalOverviewClient
          locale="en"
          warehouseId="wh-1"
          warehouseName="Sandbox Warehouse"
          initialData={initialData}
          sandboxResetSlot={sandboxResetSlot}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("T18: SCR-04 Operational Overview UI and 9s/90s idle-gated polling", () => {
  it("returns 9_000 ms refetchInterval when active and false when hidden or idle > 90s", () => {
    expect(resolveOverviewRefetchInterval(true)).toBe(9_000);
    expect(resolveOverviewRefetchInterval(false)).toBe(false);
  });

  it("renders management view with owner-only sandbox age nudge, localized labels, document progress, and polling badge", () => {
    useIdleVisibilityGateMock.mockReturnValue({ isPollingActive: true, refetchInterval: 9_000 });
    const html = renderOverview(
      {
        viewKind: "management",
        warehouseId: "wh-1",
        activeRole: "warehouse_manager",
        isSandbox: true,
        isOwner: true,
        generatedAt: "2026-12-25T12:00:00.000Z",
        polling: { enabled: true, intervalMs: 9000, idleTimeoutMs: 90000 },
        shiftActivity: {
          activeFloorWorkerCount: 2,
          activeCartCount: 1,
          activeTaskCount: 1,
        },
        taskCounts: {
          byTypeAndStatus: [{ taskType: "putaway", status: "open", count: 2 }],
          totalOpenCount: 2,
          totalInProgressCount: 1,
          totalBoundPendingCount: 0,
        },
        documentProgress: {
          asns: {
            draft: 0,
            expected: 1,
            inReceiving: 1,
            received: 0,
            discrepancy: 1,
            closed: 0,
            cancelled: 0,
          },
          outboundOrders: {
            new: 1,
            allocated: 1,
            inPicking: 0,
            picked: 0,
            checked: 1,
            packed: 1,
            shipped: 1,
            cancelled: 0,
            onHoldCount: 0,
            vipOpenCount: 1,
          },
        },
        stockSummary: {
          stockedActiveSkuCount: 24,
          activeStorageBinCount: 25,
          occupiedStorageBinCount: 18,
          quarantineLotCount: 2,
        },
        frozenBins: {
          totalFrozenCount: 2,
          byOrigin: { manual: 1, shortPick: 1, cycleCount: 0 },
          shortPickReasons: [{ reasonCode: "short_pick_discrepancy", count: 1 }],
        },
        shortageAlerts: {
          openOutboundShortageCount: 1,
          openOutboundDamagedCount: 0,
          shortShippedLast30DaysCount: 0,
        },
        pendingDiscrepancyAdjustmentCount: 3,
        sandboxAgeNotice: {
          sandboxSeededAt: "2026-12-09T12:00:00.000Z",
          ageDays: 16,
          thresholdDays: 14,
          canReset: true,
        },
        quickActions: [
          { key: "review_adjustments", href: "/w/wh-1/audit?tab=adjustments" },
          { key: "launch_cycle_count", href: "/w/wh-1/audit?tab=campaigns" },
        ],
      },
      <span data-testid="nudge-reset">Reset Action</span>,
    );

    expect(html).toContain("Online");
    expect(html).toContain("Stocked active SKUs");
    expect(html).toContain("24");
    expect(html).toContain("Demo data is 16 days old");
    expect(html).toContain("Reset Action");
    expect(html).toContain("Document Progress");
    expect(html).not.toContain("review_adjustments");
  });

  it("renders floor view without management stock metrics and paused polling state", () => {
    useIdleVisibilityGateMock.mockReturnValue({ isPollingActive: false, refetchInterval: false });
    const html = renderOverview({
      viewKind: "floor",
      warehouseId: "wh-1",
      activeRole: "picker",
      isSandbox: true,
      generatedAt: "2026-12-25T12:00:00.000Z",
      polling: { enabled: true, intervalMs: 9000, idleTimeoutMs: 90000 },
      roleQueue: {
        queueRole: "picker",
        openPutawayTaskCount: 3,
        openPutbackTaskCount: 0,
        openPickTaskCount: 2,
        needsTargetBinCount: 1,
      },
      activeWork: {
        hasActiveWork: false,
        activeTaskId: null,
        activeTaskType: null,
        activeTaskStatus: null,
        cartItemCount: 0,
      },
      shortcuts: [{ key: "open_tasks_queue", href: "/w/wh-1/tasks" }],
    });

    expect(html).toContain("Offline");
    expect(html).toContain("No active task or cart items");
    expect(html).not.toContain("Stocked active SKUs");
    expect(html).not.toContain("Pending Adjustments");
    expect(html).not.toContain("open_tasks_queue");
    expect(html).not.toContain("openPutawayTaskCount");
  });

  it("renders strictly redacted Inventory Auditor view", () => {
    useIdleVisibilityGateMock.mockReturnValue({ isPollingActive: true, refetchInterval: 9_000 });
    const html = renderOverview({
      viewKind: "auditor",
      warehouseId: "wh-1",
      activeRole: "inventory_auditor",
      isSandbox: true,
      generatedAt: "2026-12-25T12:00:00.000Z",
      polling: { enabled: true, intervalMs: 9000, idleTimeoutMs: 90000 },
      recountQueue: {
        openBlindRecountCount: 2,
        myInProgressRecountTaskId: "task-99",
        myInProgressRecountBinBarcode: "STG-01-01-1-A",
        hasActiveWork: true,
        assignedBins: [],
      },
      shortcuts: [{ key: "open_recount_queue", href: "/w/wh-1/audit?tab=recounts" }],
    });

    expect(html).toContain("Recount Queue");
    expect(html).toContain("Resume Stock Recount");
    expect(html).not.toContain("Stocked active SKUs");
    expect(html).not.toContain("Pending Adjustments");
    expect(html).not.toContain("Short-Pick Holds");
    expect(html).not.toContain("Demo data is");
  });
});
