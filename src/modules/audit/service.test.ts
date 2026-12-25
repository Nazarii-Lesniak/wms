import { describe, expect, it } from "vitest";
import type { BinFreezeHoldDto, BinFreezeHoldsResponse } from "@/modules/topology";
import { createAppError, err, ok } from "@/shared/errors";
import { extractTopologyBinFreezeHolds } from "./service";

describe("audit service topology freeze-hold adapter (F-18)", () => {
  it("unwraps BinFreezeHoldsResponse.holds into a typed hold array and returns empty array on error", () => {
    const now = new Date("2026-12-25T08:00:00.000Z");
    const manualHold: BinFreezeHoldDto = {
      id: "hold-manual-1",
      warehouseId: "wh-1",
      binId: "bin-1",
      holdOrigin: "manual",
      reasonCode: "physical_damage_spill",
      note: "Damaged pallet",
      isActive: true,
      placedByUserId: "user-1",
      placedAt: now,
      releasedByUserId: null,
      releasedAt: null,
      releaseReasonCode: null,
      releaseNote: null,
      createdAt: now,
      updatedAt: now,
    };
    const cycleCountHold: BinFreezeHoldDto = {
      id: "hold-cc-1",
      warehouseId: "wh-1",
      binId: "bin-1",
      holdOrigin: "cycle_count",
      reasonCode: "inventory_discrepancy_cycle_count",
      note: null,
      isActive: true,
      placedByUserId: "user-1",
      placedAt: now,
      releasedByUserId: null,
      releasedAt: null,
      releaseReasonCode: null,
      releaseNote: null,
      createdAt: now,
      updatedAt: now,
    };

    const response: BinFreezeHoldsResponse = {
      binId: "bin-1",
      isFrozen: true,
      activeRecountTaskId: null,
      pendingAdjustmentId: null,
      holds: [manualHold, cycleCountHold],
    };

    const unwrapped = extractTopologyBinFreezeHolds(ok(response));
    expect(Array.isArray(unwrapped)).toBe(true);
    expect(unwrapped.map((hold) => hold.id)).toEqual(["hold-manual-1", "hold-cc-1"]);
    expect(unwrapped[0]?.holdOrigin).toBe("manual");

    const failed = extractTopologyBinFreezeHolds(err(createAppError("NOT_FOUND", "Bin not found")));
    expect(failed).toEqual([]);
  });
});
