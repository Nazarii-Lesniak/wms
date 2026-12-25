import { describe, expect, it } from "vitest";
import {
  AUTOMATIC_FREEZE_REASON_CODE,
  type BinOccupancySnapshot,
  FREEZE_ACTIONS,
  FREEZE_REASON_CODES,
  formatCanonicalAddress,
  generateBulkBinsPlan,
  isBinEligibleForDeactivation,
  isBinEligibleForHardDelete,
  MANUAL_FREEZE_REASON_CODES,
  normalizeAisleOrRackSegment,
  normalizeSlotSegment,
  normalizeTierSegment,
  normalizeZoneCode,
  resolveActiveBinCap,
  resolveNextPickSequence,
  resolveTopologyCapabilities,
  STORAGE_MODES,
  TOPOLOGY_ERROR_REASONS,
  TOPOLOGY_FREE_TIER_QUOTAS,
  UNBLOCK_REASON_CODES,
  validateFreezeNote,
  validateManualFreezeInput,
  validateMetricLimit,
  validatePickSequence,
  validateUnblockInput,
  validateZoneDisplayName,
  ZONE_TYPES,
} from "./index";

describe("T2: topology domain invariants, snake-route generator, and freeze unions", () => {
  it("normalizes and validates Zone codes and display names (AC-01, AC-01b)", () => {
    expect(ZONE_TYPES).toEqual(["receiving", "storage", "quarantine", "packing", "expedition"]);

    expect(normalizeZoneCode(" stg ")).toEqual({ ok: true, value: "STG" });
    expect(normalizeZoneCode("r1")).toEqual({ ok: true, value: "R1" });
    expect(normalizeZoneCode("A")).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        details: { reason: TOPOLOGY_ERROR_REASONS.VALIDATION_FAILED },
      },
    });
    expect(normalizeZoneCode("STG-01")).toMatchObject({ ok: false });
    expect(normalizeZoneCode("TOOLONG99")).toMatchObject({ ok: false });

    expect(validateZoneDisplayName("  Main Storage  ")).toEqual({
      ok: true,
      value: "Main Storage",
    });
    expect(validateZoneDisplayName("   ")).toMatchObject({ ok: false });
  });

  it("normalizes 5-level Bin segments, formats canonical barcodes, and validates metric limits (AC-03, AC-04)", () => {
    expect(STORAGE_MODES).toEqual(["static", "dynamic"]);
    expect(normalizeAisleOrRackSegment(" 1 ")).toEqual({ ok: true, value: "01" });
    expect(normalizeAisleOrRackSegment(" 9 ")).toEqual({ ok: true, value: "09" });
    expect(normalizeAisleOrRackSegment(" 12 ")).toEqual({ ok: true, value: "12" });
    expect(normalizeAisleOrRackSegment(" a1 ")).toEqual({ ok: true, value: "A1" });
    expect(normalizeAisleOrRackSegment("A-1")).toMatchObject({ ok: false });

    expect(normalizeTierSegment(1)).toEqual({ ok: true, value: 1 });
    expect(normalizeTierSegment(99)).toEqual({ ok: true, value: 99 });
    expect(normalizeTierSegment(0)).toMatchObject({ ok: false });
    expect(normalizeTierSegment(100)).toMatchObject({ ok: false });
    expect(normalizeTierSegment(1.5)).toMatchObject({ ok: false });

    expect(normalizeSlotSegment(" a ")).toEqual({ ok: true, value: "A" });
    expect(normalizeSlotSegment(" 1 ")).toEqual({ ok: true, value: "1" });
    expect(normalizeSlotSegment("a-b")).toMatchObject({ ok: false });

    expect(
      formatCanonicalAddress({
        zoneCode: "stg",
        aisle: "01",
        rack: "02",
        tier: 1,
        slot: "A",
      }),
    ).toBe("STG-01-02-1-A");

    expect(resolveNextPickSequence({ zoneType: "storage", highestPickSequence: null })).toBe(10);
    expect(resolveNextPickSequence({ zoneType: "storage", highestPickSequence: 30 })).toBe(40);
    expect(resolveNextPickSequence({ zoneType: "receiving", highestPickSequence: 30 })).toBeNull();

    expect(validatePickSequence(null)).toEqual({ ok: true, value: null });
    expect(validatePickSequence(1)).toEqual({ ok: true, value: 1 });
    expect(validatePickSequence(0)).toMatchObject({ ok: false });
    expect(validatePickSequence(-5)).toMatchObject({ ok: false });
    expect(validatePickSequence(1.2)).toMatchObject({ ok: false });

    expect(validateMetricLimit(null, "maxWeightKg", 99999999.99)).toEqual({
      ok: true,
      value: null,
    });
    expect(validateMetricLimit(500.25, "maxWeightKg", 99999999.99)).toEqual({
      ok: true,
      value: 500.25,
    });
    expect(validateMetricLimit(0, "maxWeightKg", 99999999.99)).toMatchObject({ ok: false });
    expect(validateMetricLimit(-10, "maxWeightKg", 99999999.99)).toMatchObject({ ok: false });
    expect(validateMetricLimit(12.345, "maxWeightKg", 99999999.99)).toMatchObject({ ok: false });
  });

  it("generates atomic snake-route Bulk Bins and enforces 100-bin cap and quotas (AC-05, AC-06)", () => {
    const result = generateBulkBinsPlan({
      zoneCode: "STG",
      aisleFrom: 1,
      aisleTo: 2,
      rackFrom: 1,
      rackTo: 2,
      tierFrom: 1,
      tierTo: 2,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "B",
      startingHighestPickSequence: 20,
      storageMode: "dynamic",
      maxWeightKg: 500,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
      currentActiveBinCount: 10,
      isSandbox: false,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("Expected bulk plan success");
    }

    expect(result.value).toHaveLength(16);
    // Odd Aisle 01: Rack 01 -> 02, Tier 1 -> 2, Slot A -> B
    expect(result.value[0]?.canonicalAddress).toBe("STG-01-01-1-A");
    expect(result.value[0]?.pickSequence).toBe(30);
    expect(result.value[0]?.tierLevel).toBe(1);
    expect(result.value[7]?.canonicalAddress).toBe("STG-01-02-2-B");
    expect(result.value[7]?.pickSequence).toBe(100);
    // Even Aisle 02: Rack 02 -> 01 (snake-route), Tier 1 -> 2, Slot A -> B
    expect(result.value[8]?.canonicalAddress).toBe("STG-02-02-1-A");
    expect(result.value[8]?.pickSequence).toBe(110);
    expect(result.value[15]?.canonicalAddress).toBe("STG-02-01-2-B");
    expect(result.value[15]?.pickSequence).toBe(180);

    // Inverted bounds rejected
    expect(
      generateBulkBinsPlan({
        zoneCode: "STG",
        aisleFrom: 3,
        aisleTo: 1,
        rackFrom: 1,
        rackTo: 1,
        tierFrom: 1,
        tierTo: 1,
        slotType: "numeric",
        slotFrom: "1",
        slotTo: "1",
        startingHighestPickSequence: 0,
        storageMode: "dynamic",
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
        currentActiveBinCount: 0,
        isSandbox: false,
      }),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });

    // Batch > 100 Bins rejected
    expect(
      generateBulkBinsPlan({
        zoneCode: "STG",
        aisleFrom: 1,
        aisleTo: 10,
        rackFrom: 1,
        rackTo: 11,
        tierFrom: 1,
        tierTo: 1,
        slotType: "numeric",
        slotFrom: "1",
        slotTo: "1",
        startingHighestPickSequence: 0,
        storageMode: "dynamic",
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
        currentActiveBinCount: 0,
        isSandbox: false,
      }),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });

    // Custom Warehouse 100-bin quota overflow rejected
    expect(resolveActiveBinCap(false)).toBe(100);
    expect(resolveActiveBinCap(true)).toBe(200);
    expect(TOPOLOGY_FREE_TIER_QUOTAS.bulkMaxBatchSize).toBe(100);
    expect(
      generateBulkBinsPlan({
        zoneCode: "STG",
        aisleFrom: 1,
        aisleTo: 1,
        rackFrom: 1,
        rackTo: 2,
        tierFrom: 1,
        tierTo: 1,
        slotType: "numeric",
        slotFrom: "1",
        slotTo: "1",
        startingHighestPickSequence: 0,
        storageMode: "dynamic",
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
        currentActiveBinCount: 99,
        isSandbox: false,
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: "QUOTA_EXCEEDED",
        details: { reason: TOPOLOGY_ERROR_REASONS.CUSTOM_BIN_QUOTA_EXCEEDED },
      },
    });
  });

  it("separates manual vs automatic freeze Reason Codes and enforces Other mandatory note (AC-10, AC-11)", () => {
    expect(FREEZE_ACTIONS).toEqual(["freeze", "unblock"]);
    expect(MANUAL_FREEZE_REASON_CODES).toEqual([
      "damaged_rack_safety_hazard",
      "quality_contamination_hold",
      "inventory_discrepancy_cycle_count",
      "blocked_access_maintenance",
      "other",
    ]);
    expect(MANUAL_FREEZE_REASON_CODES).not.toContain("short_pick_discrepancy");
    expect(AUTOMATIC_FREEZE_REASON_CODE).toBe("short_pick_discrepancy");
    expect(FREEZE_REASON_CODES).toContain("short_pick_discrepancy");
    expect(UNBLOCK_REASON_CODES).toEqual([
      "issue_resolved_repaired",
      "count_audit_verified",
      "freeze_placed_in_error",
      "cycle_count_cancelled",
      "other",
    ]);

    expect(
      validateManualFreezeInput({ reasonCode: "short_pick_discrepancy", note: "Attempted forge" }),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });

    expect(validateManualFreezeInput({ reasonCode: "other", note: "   " })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });

    expect(
      validateManualFreezeInput({
        reasonCode: "other",
        note: "  Blocked by forklift repair  ",
      }),
    ).toEqual({
      ok: true,
      value: { reasonCode: "other", note: "Blocked by forklift repair" },
    });

    expect(validateFreezeNote("damaged_rack_safety_hazard", null)).toEqual({
      ok: true,
      value: null,
    });
    expect(validateUnblockInput({ reasonCode: "other", note: "" })).toMatchObject({ ok: false });
    expect(validateUnblockInput({ reasonCode: "issue_resolved_repaired", note: null })).toEqual({
      ok: true,
      value: { reasonCode: "issue_resolved_repaired", note: null },
    });
  });

  it("evaluates BinOccupancySnapshot guards and active-role capabilities", () => {
    const emptySnapshot: BinOccupancySnapshot = {
      hasCurrentStock: false,
      hasOpenTasks: false,
      hasHistoricalMovementsOrTasks: false,
    };
    expect(isBinEligibleForDeactivation(emptySnapshot)).toEqual({ ok: true, value: undefined });
    expect(isBinEligibleForHardDelete(emptySnapshot, 0)).toEqual({ ok: true, value: undefined });

    expect(
      isBinEligibleForDeactivation({
        hasCurrentStock: true,
        hasOpenTasks: false,
        hasHistoricalMovementsOrTasks: true,
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
      },
    });

    expect(
      isBinEligibleForDeactivation({
        hasCurrentStock: false,
        hasOpenTasks: true,
        hasHistoricalMovementsOrTasks: true,
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_OPEN_TASKS },
      },
    });

    expect(isBinEligibleForHardDelete(emptySnapshot, 1)).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_HISTORY_USE_DEACTIVATE },
      },
    });

    expect(resolveTopologyCapabilities("system_administrator")).toEqual({
      canConfigureTopology: true,
      canManageSoftFreeze: false,
    });
    expect(resolveTopologyCapabilities("warehouse_manager")).toEqual({
      canConfigureTopology: false,
      canManageSoftFreeze: true,
    });
    expect(resolveTopologyCapabilities("picker")).toEqual({
      canConfigureTopology: false,
      canManageSoftFreeze: false,
    });
  });
});
