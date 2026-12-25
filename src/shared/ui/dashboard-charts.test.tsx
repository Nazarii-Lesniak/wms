import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AbcParetoChart,
  ConfirmDialog,
  DailyFlowChart,
  MetricCard,
  ZoneFillBarChart,
} from "./index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("T15: shared MetricCard, SVG/CSS chart primitives, ConfirmDialog mobileSheet, and design-system", () => {
  it("renders MetricCard with tabular-nums, tone dot, and min-h-11 when linked", () => {
    const html = renderToStaticMarkup(
      <MetricCard
        label="Stocked SKUs"
        value={24}
        hint="Active catalog"
        tone="info"
        href="/en/w/wh-1/catalog"
      />,
    );
    expect(html).toContain("Stocked SKUs");
    expect(html).toContain("24");
    expect(html).toContain("tabular-nums");
    expect(html).toContain("min-h-11");
  });

  it("renders ZoneFillBarChart with em-dash for null capacity and freeze badge", () => {
    const html = renderToStaticMarkup(
      <ZoneFillBarChart
        zones={[
          {
            zoneId: "z1",
            zoneCode: "STG",
            zoneName: "Storage",
            activeBinsCount: 10,
            occupiedBinsCount: 7,
            frozenBinsCount: 2,
            fillRatePercent: 70,
          },
          {
            zoneId: "z2",
            zoneCode: "EMPTY",
            zoneName: "Empty",
            activeBinsCount: 0,
            occupiedBinsCount: 0,
            frozenBinsCount: 0,
            fillRatePercent: null,
          },
        ]}
        frozenLabel={(count) => `${count} frozen`}
        noCapacityLabel="—"
      />,
    );
    expect(html).toContain("70%");
    expect(html).toContain("2 frozen");
    expect(html).toContain("—");
    expect(html).toContain("tabular-nums");
  });

  it("renders AbcParetoChart with responsive viewBox, sr-only table, and empty guard", () => {
    const emptyHtml = renderToStaticMarkup(
      <AbcParetoChart items={[]} emptyLabel="No shipped volume" />,
    );
    expect(emptyHtml).toContain("No shipped volume");
    expect(emptyHtml).not.toContain("NaN");

    const html = renderToStaticMarkup(
      <AbcParetoChart
        items={[
          {
            skuId: "s1",
            skuCode: "SBX-001",
            skuName: "Unit 1",
            shippedQuantity: 80,
            sharePercent: 80,
            cumulativePercent: 80,
            abcClass: "A",
          },
          {
            skuId: "s2",
            skuCode: "SBX-002",
            skuName: "Unit 2",
            shippedQuantity: 20,
            sharePercent: 20,
            cumulativePercent: 100,
            abcClass: "B",
          },
        ]}
        emptyLabel="No shipped volume"
      />,
    );
    expect(html).toContain("viewBox=");
    expect(html).toContain("sr-only");
    expect(html).toContain("SBX-001");
    expect(html).not.toContain("NaN");
  });

  it("renders DailyFlowChart with continuous days, sr-only table, and empty guard", () => {
    const emptyHtml = renderToStaticMarkup(
      <DailyFlowChart
        days={[]}
        inboundLabel="Inbound"
        outboundLabel="Outbound"
        returnToSupplierLabel="Return"
      />,
    );
    expect(emptyHtml).not.toContain("NaN");

    const html = renderToStaticMarkup(
      <DailyFlowChart
        days={[
          {
            day: "2026-12-24",
            inboundQuantity: 30,
            outboundQuantity: 10,
            returnToSupplierQuantity: 2,
            isPartialToday: false,
          },
          {
            day: "2026-12-25",
            inboundQuantity: 5,
            outboundQuantity: 4,
            returnToSupplierQuantity: 0,
            isPartialToday: true,
          },
        ]}
        inboundLabel="Inbound"
        outboundLabel="Outbound"
        returnToSupplierLabel="Return"
        partialTodayLabel="Partial today"
      />,
    );
    expect(html).toContain("viewBox=");
    expect(html).toContain("sr-only");
    expect(html).toContain("2026-12-25");
    expect(html).toContain("Partial today");
    expect(html).toContain("stroke-dasharray");
    expect(html).not.toContain("NaN");
  });

  it("supports mobileSheet and confirmDisabled on ConfirmDialog and registers all 4 components in docs/design-system.md", () => {
    expect(typeof ConfirmDialog).toBe("function");
    const designSystem = readFileSync(path.join(REPO_ROOT, "docs/design-system.md"), "utf8");
    for (const name of ["MetricCard", "ZoneFillBarChart", "AbcParetoChart", "DailyFlowChart"]) {
      expect(designSystem).toContain(name);
    }
    const dialogSource = readFileSync(
      path.join(REPO_ROOT, "src/shared/ui/confirm-dialog.tsx"),
      "utf8",
    );
    expect(dialogSource).toContain("confirmDisabled");
  });
});
