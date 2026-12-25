import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/en/w/wh-1/analytics",
}));

import {
  ANALYTICAL_DASHBOARD_QUERY_OPTIONS,
  AnalyticalDashboardClient,
  type AnalyticalDashboardResponse,
} from "../index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"),
) as Record<string, unknown>;

function makeSampleDashboard(
  overrides: Partial<AnalyticalDashboardResponse> = {},
): AnalyticalDashboardResponse {
  return {
    warehouseId: "wh-1",
    timezone: "Europe/Kyiv",
    filters: {
      periodDays: 30,
      deadStockDays: 30,
      baseUom: "piece",
      availableBaseUoms: ["piece", "gram"],
    },
    history: { recordedDays: 12, isShortHistory: true },
    refreshCooldown: { cooldownSeconds: 5, nextAllowedAt: null },
    spaceUtilization: {
      zones: [
        {
          zoneId: "z1",
          zoneCode: "STG",
          zoneName: "Storage",
          activeBinsCount: 24,
          occupiedBinsCount: 18,
          frozenBinsCount: 2,
          fillRatePercent: 75,
        },
      ],
      totalActiveStorageBins: 24,
      totalOccupiedStorageBins: 18,
      totalFrozenStorageBins: 2,
    },
    abcClassification: {
      hasShippedVolume: true,
      totalShippedQuantity: 100,
      zeroVolumeActiveSkusCount: 5,
      items: [
        {
          skuId: "s1",
          skuCode: "SBX-001",
          skuName: "Retail Unit 1",
          shippedQuantity: 85,
          sharePercent: 85,
          cumulativePercent: 85,
          abcClass: "A",
        },
      ],
    },
    deadStock: {
      thresholdDays: 30,
      actionableCount: 1,
      actionableLots: [
        {
          skuId: "s2",
          skuCode: "SBX-002",
          skuName: "Slow Unit",
          baseUom: "piece",
          batchId: null,
          batchCode: null,
          binId: "b2",
          canonicalAddress: "STG-01-01-2-A",
          quantityOnHand: 10,
          ageDays: 45,
          isBatchHold: false,
          isExpired: false,
        },
      ],
      heldOrExpiredCount: 1,
      heldOrExpiredLots: [
        {
          skuId: "s3",
          skuCode: "SBX-003",
          skuName: "Held Unit",
          baseUom: "piece",
          batchId: "lot3",
          batchCode: "LOT-003-A",
          binId: "b3",
          canonicalAddress: "STG-01-01-3-A",
          quantityOnHand: 5,
          ageDays: 50,
          isBatchHold: true,
          isExpired: false,
        },
      ],
    },
    flowTrends: {
      periodDays: 30,
      timezone: "Europe/Kyiv",
      days: [
        {
          day: "2026-12-25",
          inboundQuantity: 20,
          outboundQuantity: 10,
          returnToSupplierQuantity: 2,
          isPartialToday: true,
        },
      ],
      totalInboundQuantity: 20,
      totalOutboundQuantity: 10,
      totalReturnToSupplierQuantity: 2,
    },
    exceptions: {
      checkerDiscrepancyLinesCount: 1,
      distinctShortPickFreezeCount: 1,
    },
    cycleCountAccuracy: {
      completedTasksCount: 4,
      accurateTasksCount: 3,
      accuracyPercent: 75,
      pendingReviewCount: 1,
      selfApprovedCount: 2,
    },
    shrinkageAndSurplus: {
      totalWriteOffQuantity: 9,
      quarantineWriteOffQuantity: 5,
      totalSurplusQuantity: 7,
      selfApprovedCount: 3,
      byReasonCode: [],
    },
    generatedAt: "2026-12-25T12:00:00.000Z",
    ...overrides,
  };
}

function renderDashboard(props: {
  readonly initialData?: AnalyticalDashboardResponse | null;
  readonly initialErrorKey?: string | null;
  readonly accessDenied?: boolean;
}) {
  const queryClient = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <AnalyticalDashboardClient
          locale="en"
          warehouseId="wh-1"
          initialData={props.initialData ?? null}
          initialErrorKey={props.initialErrorKey ?? null}
          accessDenied={props.accessDenied ?? false}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("T19: SCR-07 Analytical Dashboard UI", () => {
  it("disables automatic background polling (refetchInterval: false, refetchOnWindowFocus: false)", () => {
    expect(ANALYTICAL_DASHBOARD_QUERY_OPTIONS.refetchInterval).toBe(false);
    expect(ANALYTICAL_DASHBOARD_QUERY_OPTIONS.refetchOnWindowFocus).toBe(false);
  });

  it("renders all 6 sections, short-history caveat, and self-approved badges", () => {
    const html = renderDashboard({ initialData: makeSampleDashboard() });

    expect(html).toContain("Space Utilization (Fill Rate)");
    expect(html).toContain("ABC Classification");
    expect(html).toContain("Dead Stock");
    expect(html).toContain("Daily Boundary Flows");
    expect(html).toContain("Quality Exceptions &amp; Cycle-Count Accuracy");
    expect(html).toContain("Shrinkage &amp; Surplus (Un-netted)");
    expect(html).toContain("Only 12 days of recorded history exist");
    expect(html).toContain("Self-approved");
  });

  it("renders explicit 400 invalid-filter alert and 403 access-denied notice", () => {
    const invalidHtml = renderDashboard({
      initialData: null,
      initialErrorKey: "errors.reasons.analytics_unsupported_filter",
    });
    expect(invalidHtml).toContain("Period must be 7, 30, or 90 days");

    const deniedHtml = renderDashboard({
      initialData: null,
      accessDenied: true,
    });
    expect(deniedHtml).toContain("Management Role Required");
    expect(deniedHtml).not.toContain("Space Utilization");
  });
});
