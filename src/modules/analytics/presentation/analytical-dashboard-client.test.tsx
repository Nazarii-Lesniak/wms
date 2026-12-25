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
    generatedAt: "2026-12-25T12:00:00.000Z",
    polling: { enabled: false },
    filters: {
      periodDays: 30,
      deadStockDays: 30,
      selectedBaseUom: "piece",
      availableBaseUoms: [
        { baseUom: "piece", activeSkuCount: 16 },
        { baseUom: "gram", activeSkuCount: 8 },
      ],
    },
    history: {
      earliestRecordAt: "2026-12-14T08:00:00.000Z",
      recordedCalendarDays: 12,
      isShortForPeriod: true,
      isShortForDeadStock: true,
    },
    refreshCooldown: { cooldownSeconds: 5, retryAfterSeconds: 0 },
    spaceUtilization: {
      zones: [
        {
          zoneId: "z1",
          zoneCode: "STG",
          zoneDisplayName: "Storage",
          activeStorageBinCount: 24,
          occupiedStorageBinCount: 18,
          softFrozenBinCount: 2,
          fillRatePercent: 75,
        },
      ],
      totalActiveStorageBinCount: 24,
      totalOccupiedStorageBinCount: 18,
      totalFillRatePercent: 75,
      totalSoftFrozenBinCount: 2,
    },
    abcClassification: {
      baseUom: "piece",
      hasShippedVolume: true,
      totalDispatchedQuantity: 100,
      zeroVolumeActiveSkuCount: 5,
      totalActiveSkuCount: 6,
      classCounts: { a: 1, b: 0, c: 0 },
      items: [
        {
          skuId: "s1",
          skuCode: "SBX-001",
          skuName: "Retail Unit 1",
          dispatchedQuantity: 85,
          sharePercent: 85,
          cumulativeSharePercent: 85,
          classification: "A",
        },
      ],
    },
    deadStock: {
      thresholdDays: 30,
      actionableLotCount: 1,
      excludedHeldOrExpiredLotCount: 1,
      actionableLots: [
        {
          skuId: "s2",
          skuCode: "SBX-002",
          skuName: "Slow Unit",
          baseUom: "piece",
          batchId: null,
          batchNumber: null,
          expiryDate: null,
          binId: "b2",
          binCanonicalAddress: "STG-01-01-2-A",
          quantityOnHand: 10,
          earliestReceiptAt: "2026-11-10T00:00:00.000Z",
          ageDays: 45,
          isBatchOnHold: false,
          isExpired: false,
        },
      ],
      excludedLots: [
        {
          skuId: "s3",
          skuCode: "SBX-003",
          skuName: "Held Unit",
          baseUom: "piece",
          batchId: "lot3",
          batchNumber: "LOT-003-A",
          expiryDate: "2027-06-01",
          binId: "b3",
          binCanonicalAddress: "STG-01-01-3-A",
          quantityOnHand: 5,
          earliestReceiptAt: "2026-11-05T00:00:00.000Z",
          ageDays: 50,
          isBatchOnHold: true,
          isExpired: false,
        },
      ],
    },
    flowTrends: {
      baseUom: "piece",
      timezone: "Europe/Kyiv",
      totals: {
        inboundSupplierReceiptQuantity: 20,
        outboundDispatchQuantity: 10,
        quarantineReturnToSupplierQuantity: 2,
      },
      points: [
        {
          date: "2026-12-25",
          isPartialCurrentDay: true,
          inboundSupplierReceiptQuantity: 20,
          outboundDispatchQuantity: 10,
          quarantineReturnToSupplierQuantity: 2,
        },
      ],
    },
    exceptions: {
      checkerDiscrepancyLineCount: 2,
      checkerShortageLineCount: 1,
      checkerDamagedLineCount: 1,
      distinctShortPickFreezeHoldCount: 1,
      activeShortPickFreezeHoldCount: 1,
      resolvedShortPickFreezeHoldCount: 0,
      nonDoubleCountCaveat: true,
    },
    cycleCountAccuracy: {
      completedTaskCount: 4,
      exactMatchTaskCount: 3,
      varianceOrUnmatchedTaskCount: 1,
      unmatchedFindingTaskCount: 1,
      accuracyPercent: 75,
      pendingReviewCount: 1,
      excludedCancelledTaskCount: 0,
      excludedRejectedAttemptCount: 1,
    },
    shrinkageAndSurplus: {
      baseUom: "piece",
      totalWriteOffQuantity: 9,
      quarantineScrapQuantity: 5,
      otherWriteOffQuantity: 4,
      totalSurplusQuantity: 7,
      excludedOpeningBalanceQuantity: 200,
      byReasonCode: [{ reasonCode: "quarantine_scrap", direction: "write_off", quantity: 5 }],
    },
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

  it("renders all 6 sections, Dead Stock lot tables, byReasonCode, caveat, self-approval links, and short-history caveat", () => {
    const html = renderDashboard({ initialData: makeSampleDashboard() });

    expect(html).toContain("Space Utilization (Fill Rate)");
    expect(html).toContain("ABC Classification");
    expect(html).toContain("Dead Stock");
    expect(html).toContain("SBX-002");
    expect(html).toContain("SBX-003");
    expect(html).toContain("Daily Boundary Flows");
    expect(html).toContain("Quality Exceptions &amp; Cycle-Count Accuracy");
    expect(html).toContain("Shrinkage &amp; Surplus (Un-netted)");
    expect(html).toContain("Only 12 days of recorded history exist");
    expect(html).toContain("Self-approved");
    expect(html).toContain("/en/w/wh-1/audit/adjustments/adj-1");
  });

  it("renders explicit 400 invalid-filter alert with Reset Filters CTA and 403 access-denied notice", () => {
    const invalidHtml = renderDashboard({
      initialData: null,
      initialErrorKey: "errors.reasons.analytics_unsupported_filter",
    });
    expect(invalidHtml).toContain("Period must be 7, 30, or 90 days");
    expect(invalidHtml).toContain("Reset Filters");

    const deniedHtml = renderDashboard({
      initialData: null,
      accessDenied: true,
    });
    expect(deniedHtml).toContain("Management Role Required");
    expect(deniedHtml).not.toContain("Space Utilization");
  });

  it("localizes real LedgerReasonCode adjustment reason codes in Shrinkage & Surplus", () => {
    const html = renderDashboard({
      initialData: makeSampleDashboard({
        shrinkageAndSurplus: {
          baseUom: "piece",
          totalWriteOffQuantity: 12,
          quarantineScrapQuantity: 0,
          otherWriteOffQuantity: 12,
          totalSurplusQuantity: 5,
          excludedOpeningBalanceQuantity: 0,
          byReasonCode: [
            { reasonCode: "found_stock", direction: "surplus", quantity: 5 },
            { reasonCode: "damage_write_off", direction: "write_off", quantity: 4 },
            { reasonCode: "missing_write_off", direction: "write_off", quantity: 5 },
            { reasonCode: "outbound_shortage_write_off", direction: "write_off", quantity: 3 },
          ],
        },
      }),
    });

    expect(html).toContain("Found Stock");
    expect(html).toContain("Damage Write-Off");
    expect(html).toContain("Missing Stock Write-Off");
    expect(html).toContain("Outbound Shortage Write-Off");
    expect(html).not.toContain("found_stock");
    expect(html).not.toContain("damage_write_off");
    expect(html).not.toContain("missing_write_off");
    expect(html).not.toContain("outbound_shortage_write_off");
  });
});
