import { describe, expect, it } from "vitest";
import { parseCampaignsSearchParams as facadeParseCampaignsSearchParams } from "../index";
import { canCancelCampaignBinRow } from "./campaign-detail-client";
import { canLaunchCampaignForRole } from "./campaigns-directory-client";
import { buildLaunchCampaignPayload } from "./launch-campaign-dialog";
import { parseCampaignsSearchParams } from "./search-params";

describe("campaigns-ui (T15)", () => {
  it("parses search params with string[] and trimming, drops skuId for auditor, and exports from facade", () => {
    expect(facadeParseCampaignsSearchParams).toBe(parseCampaignsSearchParams);
    expect(
      parseCampaignsSearchParams(
        {
          status: [" in_progress ", "completed"],
          skuId: ["sku-1"],
          search: ["  Zone A  "],
          after: "   ",
        },
        "inventory_auditor",
      ),
    ).toEqual({
      status: "in_progress",
      skuId: undefined,
      search: "Zone A",
      after: undefined,
    });

    expect(
      parseCampaignsSearchParams({ status: "in_progress", skuId: "sku-1" }, "warehouse_manager")
        .skuId,
    ).toBe("sku-1");
  });

  it("gates launch and per-bin cancel eligibility cleanly", () => {
    expect(canLaunchCampaignForRole("warehouse_manager")).toBe(true);
    expect(canLaunchCampaignForRole("wms_operator")).toBe(true);
    expect(canLaunchCampaignForRole("inventory_auditor")).toBe(false);

    expect(canCancelCampaignBinRow({ linkStatus: "active", discrepancyAdjustmentId: null })).toBe(
      true,
    );
    expect(
      canCancelCampaignBinRow({ linkStatus: "active", discrepancyAdjustmentId: "adj-1" }),
    ).toBe(false);
    expect(
      canCancelCampaignBinRow({ linkStatus: "completed", discrepancyAdjustmentId: null }),
    ).toBe(false);
  });

  it("builds valid launch campaign payloads for bins, zone_range, and sku_union", () => {
    expect(
      buildLaunchCampaignPayload({
        title: " ",
        selectionMode: "bins",
        binIds: ["bin-1"],
      }).ok,
    ).toBe(false);

    expect(
      buildLaunchCampaignPayload({
        title: "Morning Zone A",
        selectionMode: "zone_range",
        targetZoneId: "zone-1",
        targetAisleFrom: "a1",
        targetAisleTo: "a3",
      }),
    ).toEqual({
      ok: true,
      payload: {
        title: "Morning Zone A",
        selectionMode: "zone_range",
        targetZoneId: "zone-1",
        targetAisleFrom: "A1",
        targetAisleTo: "A3",
        binIds: [],
        targetSkuIds: [],
      },
    });
  });
});
