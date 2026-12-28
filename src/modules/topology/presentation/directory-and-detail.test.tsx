import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BinFreezeEventDto, BinSummaryDto, ZoneSummaryDto } from "../service";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

import { BinDetailClient, buildDeletedBinRedirectHref } from "./bin-detail-client";
import { parseTopologyDirectorySearchParams } from "./search-params";
import { TopologyDirectoryClient } from "./topology-directory-client";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"),
) as Record<string, unknown>;
const ukMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/uk.json"), "utf8"),
) as Record<string, unknown>;

const now = new Date("2026-12-09T10:00:00.000Z");

const sampleZone: ZoneSummaryDto = {
  id: "z-1",
  warehouseId: "wh-1",
  code: "STG",
  displayName: "Main Storage",
  zoneType: "storage",
  totalBinCount: 1,
  activeBinCount: 1,
  createdAt: now,
  updatedAt: now,
};

const sampleBin: BinSummaryDto = {
  id: "b-1",
  warehouseId: "wh-1",
  zoneId: "z-1",
  zoneCode: "STG",
  zoneDisplayName: "Main Storage",
  zoneType: "storage",
  aisle: "01",
  rack: "02",
  tier: 1,
  slot: "A",
  canonicalAddress: "STG-01-02-1-A",
  tierLevel: 1,
  storageMode: "dynamic",
  pickSequence: 10,
  maxWeightKg: 500,
  maxLengthCm: 120,
  maxWidthCm: 80,
  maxHeightCm: 150,
  isActive: true,
  isFrozen: true,
  currentFreezeReasonCode: "damaged_rack_safety_hazard",
  createdAt: now,
  updatedAt: now,
};

const sampleEvent: BinFreezeEventDto = {
  id: "ev-1",
  warehouseId: "wh-1",
  binId: "b-1",
  actorUserId: null,
  actorDisplayName: null,
  action: "freeze",
  reasonCode: "damaged_rack_safety_hazard",
  note: "Bent beam",
  createdAt: now,
};

describe("T11: SCR-01 TopologyDirectoryClient and SCR-03 BinDetailClient", () => {
  it("parses URL directory filter params and flags invalid query params without crashing", () => {
    expect(
      parseTopologyDirectorySearchParams({
        zone_type: "storage",
        is_frozen: "true",
        search: "STG-01",
      }),
    ).toMatchObject({
      invalidQuery: false,
      filters: {
        zoneType: "storage",
        isFrozen: true,
        search: "STG-01",
      },
    });

    expect(
      parseTopologyDirectorySearchParams({
        is_active: "maybe",
      }),
    ).toMatchObject({ invalidQuery: true });

    expect(
      parseTopologyDirectorySearchParams({
        zone_id: "not-a-uuid",
        after: "bad-cursor",
      }),
    ).toMatchObject({
      invalidQuery: true,
      filters: {
        zoneId: undefined,
        after: undefined,
      },
    });

    expect(
      parseTopologyDirectorySearchParams({
        deleted: "1",
        readiness_warning: "storage",
        zone_type: "storage",
      }),
    ).toMatchObject({
      invalidQuery: false,
      deletedBinToast: true,
      readinessWarningZoneType: "storage",
      normalizedQueryString: "zone_type=storage",
    });
  });

  it("renders SCR-01 with role-gated controls, quota counter, empty states, and preserved filter links (AC-13)", () => {
    const pickerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <TopologyDirectoryClient
          locale="en"
          warehouseId="wh-1"
          zones={[sampleZone]}
          bins={[sampleBin]}
          quotaSummary={{
            activeBinCount: 1,
            activeBinCap: 100,
            remainingActiveBins: 99,
            isSandbox: false,
          }}
          capabilities={{ canConfigureTopology: false, canManageSoftFreeze: false }}
          activeFilters={{}}
          currentQueryString="zone_type=storage&is_frozen=true"
          hasNext={true}
          nextCursor="0194f0b0-0000-7000-8000-000000000099"
          invalidQuery={false}
        />
      </NextIntlClientProvider>,
    );

    expect(pickerHtml).toContain("Active Bins: 1 / 100");
    expect(pickerHtml).toContain("STG-01-02-1-A");
    expect(pickerHtml).toContain("Damaged Rack / Safety Hazard");
    expect(pickerHtml).toContain("Next page");
    expect(pickerHtml).not.toContain(">Confirm<");
    expect(pickerHtml).toContain("inline-flex min-h-11 items-center font-mono text-base");
    expect(pickerHtml).not.toContain("Create Zone");
    expect(pickerHtml).not.toContain("Bulk Generate");
    expect(pickerHtml).not.toContain("Soft Freeze</button>");

    const ukHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" messages={ukMessages} timeZone="Europe/Kyiv">
        <TopologyDirectoryClient
          locale="uk"
          warehouseId="wh-1"
          zones={[sampleZone]}
          bins={[sampleBin]}
          quotaSummary={{
            activeBinCount: 1,
            activeBinCap: 100,
            remainingActiveBins: 99,
            isSandbox: false,
          }}
          capabilities={{ canConfigureTopology: false, canManageSoftFreeze: false }}
          activeFilters={{}}
          currentQueryString=""
          hasNext={false}
          nextCursor={null}
          invalidQuery={false}
        />
      </NextIntlClientProvider>,
    );
    expect(ukHtml).toContain("500 кг");
    expect(ukHtml).toContain("120×80×150 см");

    const adminEmptyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <TopologyDirectoryClient
          locale="en"
          warehouseId="wh-1"
          zones={[]}
          bins={[]}
          quotaSummary={{
            activeBinCount: 0,
            activeBinCap: 100,
            remainingActiveBins: 100,
            isSandbox: false,
          }}
          capabilities={{ canConfigureTopology: true, canManageSoftFreeze: false }}
          activeFilters={{}}
          currentQueryString=""
          hasNext={false}
          nextCursor={null}
          invalidQuery={false}
        />
      </NextIntlClientProvider>,
    );

    expect(adminEmptyHtml).toContain("No Zones or Bins created yet");
    expect(adminEmptyHtml).toContain("Create Zone");
  });

  it("renders SCR-03 with preserved back link, deleted-actor fallback, and empty history state (AC-13)", () => {
    const supervisorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <BinDetailClient
          locale="en"
          warehouseId="wh-1"
          bin={sampleBin}
          freezeHistory={[sampleEvent]}
          capabilities={{ canConfigureTopology: false, canManageSoftFreeze: true }}
          backQueryString="zone_type=storage&amp;is_frozen=true"
        />
      </NextIntlClientProvider>,
    );

    expect(supervisorHtml).toContain("STG-01-02-1-A");
    expect(supervisorHtml).toContain("Back to Topology");
    expect(supervisorHtml).toContain("Deleted account");
    expect(supervisorHtml).toContain("Unblock");
    expect(supervisorHtml).not.toContain("Deactivate");

    const emptyHistoryHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <BinDetailClient
          locale="en"
          warehouseId="wh-1"
          bin={{ ...sampleBin, isFrozen: false, currentFreezeReasonCode: null }}
          freezeHistory={[]}
          capabilities={{ canConfigureTopology: false, canManageSoftFreeze: false }}
          backQueryString=""
        />
      </NextIntlClientProvider>,
    );

    expect(emptyHistoryHtml).toContain("No Soft Freeze events recorded");

    const ukDetailHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" messages={ukMessages} timeZone="Europe/Kyiv">
        <BinDetailClient
          locale="uk"
          warehouseId="wh-1"
          bin={sampleBin}
          freezeHistory={[]}
          capabilities={{ canConfigureTopology: false, canManageSoftFreeze: false }}
          backQueryString=""
        />
      </NextIntlClientProvider>,
    );
    expect(ukDetailHtml).toContain("500 кг");
    expect(ukDetailHtml).toContain("120×80×150 см");

    // F-03: deleting from SCR-03 preserves toast & readiness warning across redirect to SCR-01
    const redirectHref = buildDeletedBinRedirectHref(
      "/en/w/wh-1/topology?zone_type=storage",
      "storage",
    );
    expect(redirectHref).toBe(
      "/en/w/wh-1/topology?zone_type=storage&deleted=1&readiness_warning=storage",
    );

    const afterDeleteHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <TopologyDirectoryClient
          locale="en"
          warehouseId="wh-1"
          zones={[sampleZone]}
          bins={[]}
          quotaSummary={{
            activeBinCount: 0,
            activeBinCap: 100,
            remainingActiveBins: 100,
            isSandbox: false,
          }}
          capabilities={{ canConfigureTopology: true, canManageSoftFreeze: false }}
          activeFilters={{}}
          currentQueryString=""
          hasNext={false}
          nextCursor={null}
          invalidQuery={false}
          initialDeletedToast={true}
          initialReadinessWarningZoneType="storage"
        />
      </NextIntlClientProvider>,
    );
    expect(afterDeleteHtml).toContain("Bin permanently deleted.");
    expect(afterDeleteHtml).toContain("0 active unfrozen Bins remain in Storage Zones");
  });
});
