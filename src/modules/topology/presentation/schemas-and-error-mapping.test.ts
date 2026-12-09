import { describe, expect, it } from "vitest";
import { createAppError } from "@/shared/errors";
import { TOPOLOGY_ERROR_REASONS } from "../domain";
import * as topologyFacade from "../index";
import { resolveTopologyError } from "./error-mapping";
import {
  binCreateSchema,
  binUpdateSchema,
  bulkGenerateBinsSchema,
  manualSoftFreezeSchema,
  unblockBinSchema,
  zoneCreateSchema,
} from "./schemas";

describe("T8: topology service facade, Zod 4 schemas, and error mapping", () => {
  it("validates Zone, Bin, Bulk Generator, and rejects short_pick_discrepancy in manual Soft Freeze schema (AC-01b, AC-04, AC-11)", () => {
    expect(
      zoneCreateSchema.safeParse({
        code: " stg ",
        displayName: "Main Storage",
        zoneType: "storage",
      }).success,
    ).toBe(true);
    expect(
      zoneCreateSchema.safeParse({
        code: "ST-1",
        displayName: "Bad",
        zoneType: "storage",
      }).success,
    ).toBe(false);

    expect(
      binCreateSchema.safeParse({
        zoneId: "0194f0b0-0000-7000-8000-000000000001",
        aisle: "1",
        rack: "2",
        tier: 1,
        slot: "a",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: 500.25,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }).success,
    ).toBe(true);

    expect(
      binCreateSchema.safeParse({
        zoneId: "0194f0b0-0000-7000-8000-000000000001",
        aisle: "1",
        rack: "2",
        tier: 1,
        slot: "a",
        storageMode: "dynamic",
        pickSequence: 0,
        maxWeightKg: 12.345,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }).success,
    ).toBe(false);

    expect(
      binUpdateSchema.safeParse({
        storageMode: "static",
        pickSequence: 20,
        maxWeightKg: 250,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }).success,
    ).toBe(true);

    expect(
      bulkGenerateBinsSchema.safeParse({
        zoneId: "0194f0b0-0000-7000-8000-000000000001",
        aisleFrom: 3,
        aisleTo: 1,
        rackFrom: 1,
        rackTo: 1,
        tierFrom: 1,
        tierTo: 1,
        slotType: "numeric",
        slotFrom: "1",
        slotTo: "1",
        storageMode: "dynamic",
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }).success,
    ).toBe(false);

    // Crafted manual Soft Freeze with short_pick_discrepancy MUST fail Zod validation
    expect(
      manualSoftFreezeSchema.safeParse({
        reasonCode: "short_pick_discrepancy",
        note: "Attempted forge",
      }).success,
    ).toBe(false);

    expect(
      manualSoftFreezeSchema.safeParse({
        reasonCode: "other",
        note: "   ",
      }).success,
    ).toBe(false);

    expect(
      manualSoftFreezeSchema.safeParse({
        reasonCode: "damaged_rack_safety_hazard",
        note: null,
      }).success,
    ).toBe(true);

    expect(
      unblockBinSchema.safeParse({
        reasonCode: "other",
        note: "Verified safe",
      }).success,
    ).toBe(true);
  });

  it("maps every TOPOLOGY_ERROR_REASONS token and rate-limit cooldown metadata (AC-06b)", () => {
    for (const reason of Object.values(TOPOLOGY_ERROR_REASONS)) {
      const mapped = resolveTopologyError(createAppError("CONFLICT", "Error", { reason }));
      expect(mapped.errorKey).toMatch(/^errors\.reasons\.topology_/);
    }

    const rateLimited = resolveTopologyError(
      createAppError("RATE_LIMITED", "Rate limited", {
        reason: TOPOLOGY_ERROR_REASONS.BULK_RATE_LIMIT_EXCEEDED,
        retryAfterSeconds: 42,
      }),
    );
    expect(rateLimited.errorKey).toBe("errors.reasons.topology_bulk_rate_limit_exceeded");
    expect(rateLimited.errorParams).toEqual({ seconds: 42 });
  });

  it("exports typed server facade functions including setBinOccupancyProvider and applyAutomaticShortPickFreeze", () => {
    expect(typeof topologyFacade.setBinOccupancyProvider).toBe("function");
    expect(typeof topologyFacade.applyAutomaticShortPickFreeze).toBe("function");
    expect(typeof topologyFacade.listZones).toBe("function");
    expect(typeof topologyFacade.listBins).toBe("function");
    expect(typeof topologyFacade.getBinDetail).toBe("function");
    expect(typeof topologyFacade.createZone).toBe("function");
    expect(typeof topologyFacade.bulkGenerateBins).toBe("function");
    expect(typeof topologyFacade.softFreezeBin).toBe("function");
  });
});
