import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"),
) as Record<string, unknown>;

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

  it("renders management view with owner-only sandbox age nudge and polling badge", () => {
    useIdleVisibilityGateMock.mockReturnValue({ isPollingActive: true, refetchInterval: 9_000 });
    const html = renderOverview(
      {
        viewKind: "management",
        warehouseId: "wh-1",
        activeRole: "warehouse_manager",
        isSandbox: true,
        isOwner: true,
        sandboxAgeDays: 16,
        showSandboxAgeNudge: true,
        activeTaskCounts: [{ taskType: "putaway", status: "queued", count: 2 }],
        asnProgressCounts: [{ status: "expected", count: 1 }],
        outboundProgressCounts: [{ status: "allocated", count: 1 }],
        stockedActiveSkusCount: 24,
        stockedActiveBinsCount: 18,
        frozenBinsCount: 2,
        shortPickFreezeCount: 1,
        frozenBinReasons: [],
        outboundShortageAlertsCount: 1,
        pendingAdjustmentsCount: 3,
        allowedQuickActions: ["review_adjustments", "launch_cycle_count"],
        generatedAt: "2026-12-25T12:00:00.000Z",
      },
      <span data-testid="nudge-reset">Reset Action</span>,
    );

    expect(html).toContain("Live (9s)");
    expect(html).toContain("Stocked active SKUs");
    expect(html).toContain("24");
    expect(html).toContain("Sandbox data is 16 days old");
    expect(html).toContain("Reset Action");
  });

  it("renders floor view without management stock metrics and paused polling state", () => {
    useIdleVisibilityGateMock.mockReturnValue({ isPollingActive: false, refetchInterval: false });
    const html = renderOverview({
      viewKind: "floor",
      warehouseId: "wh-1",
      activeRole: "picker",
      activeTaskOrCart: {
        hasActiveWork: false,
        taskId: null,
        taskType: null,
        status: null,
        cartItemCount: 0,
      },
      queues: { openPutawayTasks: 3, openPickTasks: 2 },
      shortcuts: [{ id: "putaway_tasks", href: "/w/wh-1/tasks" }],
      generatedAt: "2026-12-25T12:00:00.000Z",
    });

    expect(html).toContain("Paused (idle/hidden)");
    expect(html).toContain("No active task or cart items");
    expect(html).not.toContain("Stocked active SKUs");
    expect(html).not.toContain("Pending Adjustments");
  });

  it("renders strictly redacted Inventory Auditor view", () => {
    useIdleVisibilityGateMock.mockReturnValue({ isPollingActive: true, refetchInterval: 9_000 });
    const html = renderOverview({
      viewKind: "auditor",
      warehouseId: "wh-1",
      activeRole: "inventory_auditor",
      blindRecountQueues: { queuedCount: 2, inProgressByMeCount: 1 },
      activeRecountTaskId: "task-99",
      generatedAt: "2026-12-25T12:00:00.000Z",
    });

    expect(html).toContain("Blind Recount Queue");
    expect(html).toContain("Resume Blind Recount");
    expect(html).not.toContain("Stocked active SKUs");
    expect(html).not.toContain("Pending Adjustments");
    expect(html).not.toContain("Short-Pick Freezes");
    expect(html).not.toContain("Sandbox data is");
  });
});
