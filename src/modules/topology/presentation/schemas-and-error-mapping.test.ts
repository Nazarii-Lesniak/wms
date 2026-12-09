import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createAppError } from "@/shared/errors";
import { TOPOLOGY_ERROR_REASONS } from "../domain";
import * as topologyFacade from "../index";
import { resolveTopologyError, translateTopologyFieldError } from "./error-mapping";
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

    // F-16: all bulkGenerateBinsSchema & binCreateSchema validation failures emit valid topology.validation.* i18n keys
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const enMessages = JSON.parse(
      readFileSync(path.join(repoRoot, "messages/en.json"), "utf8"),
    ) as { topology: { validation: Record<string, string> } };
    const ukMessages = JSON.parse(
      readFileSync(path.join(repoRoot, "messages/uk.json"), "utf8"),
    ) as { topology: { validation: Record<string, string> } };

    const invalidBulk = bulkGenerateBinsSchema.safeParse({
      zoneId: "not-a-uuid",
      aisleFrom: 0,
      aisleTo: 10000,
      rackFrom: 1.5,
      rackTo: Number.NaN,
      tierFrom: 0,
      tierTo: 100,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "B",
      storageMode: "invalid",
      maxWeightKg: Number.NaN,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(invalidBulk.success).toBe(false);
    if (!invalidBulk.success) {
      for (const issue of invalidBulk.error.issues) {
        expect(issue.message).toMatch(/^topology\.validation\./);
        const key = issue.message.replace("topology.validation.", "");
        expect(enMessages.topology.validation[key]).toBeTruthy();
        expect(ukMessages.topology.validation[key]).toBeTruthy();
      }
    }

    const invalidBin = binCreateSchema.safeParse({
      zoneId: "not-a-uuid",
      aisle: "1",
      rack: "1",
      tier: Number.NaN,
      slot: "A",
      storageMode: "invalid",
      pickSequence: Number.NaN,
      maxWeightKg: Number.NaN,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(invalidBin.success).toBe(false);
    if (!invalidBin.success) {
      for (const issue of invalidBin.error.issues) {
        expect(issue.message).toMatch(/^topology\.validation\./);
        const key = issue.message.replace("topology.validation.", "");
        expect(enMessages.topology.validation[key]).toBeTruthy();
        expect(ukMessages.topology.validation[key]).toBeTruthy();
      }
    }
  });

  it("maps every TOPOLOGY_ERROR_REASONS token and rate-limit cooldown metadata (AC-06b)", () => {
    for (const reason of Object.values(TOPOLOGY_ERROR_REASONS)) {
      const mapped = resolveTopologyError(createAppError("CONFLICT", "Error", { reason }));
      expect(mapped.errorKey).toMatch(/^errors\.reasons\.topology_/);
    }

    const rateLimited = resolveTopologyError(
      createAppError("RATE_LIMITED", "Rate limited", {
        reason: TOPOLOGY_ERROR_REASONS.BULK_RATE_LIMIT_EXCEEDED,
        retry_after_seconds: 42,
      }),
    );
    expect(rateLimited.errorKey).toBe("errors.reasons.topology_bulk_rate_limit_exceeded");
    expect(rateLimited.errorParams).toEqual({ seconds: 42 });

    expect(translateTopologyFieldError((key) => key, "topology.validation.bulkRangeBound")).toBe(
      "topology.validation.bulkRangeBound",
    );
    expect(translateTopologyFieldError((key) => key, "Unexpected raw message")).toBe(
      "errors.reasons.topology_validation_failed",
    );
    expect(translateTopologyFieldError((key) => key, undefined)).toBeUndefined();

    // F-04: canonical_address, conflictingAddress, and remaining_active_bins interpolate cleanly
    const dupSingle = resolveTopologyError(
      createAppError("CONFLICT", "Duplicate", {
        reason: TOPOLOGY_ERROR_REASONS.BIN_ADDRESS_DUPLICATE,
        canonical_address: "STG-01-02-1-A",
      }),
    );
    expect(dupSingle.errorParams).toEqual({ address: "STG-01-02-1-A" });

    const dupBulk = resolveTopologyError(
      createAppError("CONFLICT", "Duplicate", {
        reason: TOPOLOGY_ERROR_REASONS.BIN_ADDRESS_DUPLICATE,
        conflictingAddress: "STG-01-02-1-B",
      }),
    );
    expect(dupBulk.errorParams).toEqual({ address: "STG-01-02-1-B" });

    const quotaCustom = resolveTopologyError(
      createAppError("QUOTA_EXCEEDED", "Quota", {
        reason: TOPOLOGY_ERROR_REASONS.CUSTOM_BIN_QUOTA_EXCEEDED,
        remaining_active_bins: 3,
      }),
    );
    expect(quotaCustom.errorParams).toEqual({ remaining: 3 });

    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    for (const localeFile of ["messages/en.json", "messages/uk.json"]) {
      const messages = JSON.parse(readFileSync(path.join(repoRoot, localeFile), "utf8")) as {
        errors: { reasons: Record<string, string> };
      };
      expect(messages.errors.reasons.topology_bin_address_duplicate).toContain("{address}");
      expect(messages.errors.reasons.topology_custom_bin_quota_exceeded).toContain("{remaining}");
    }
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
