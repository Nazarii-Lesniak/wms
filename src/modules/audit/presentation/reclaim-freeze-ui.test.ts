import { describe, expect, it } from "vitest";
import {
  buildLayerManualHoldPayload,
  buildReleaseHoldPayload,
  hasCoexistingAuditHold,
} from "./freeze-hold-dialog";
import { buildReclaimRecountPayload } from "./reclaim-recount-dialog";

describe("reclaim-freeze-ui (T18)", () => {
  it("validates reclaim recount payload and requires explanation when reasonCode is other", () => {
    expect(buildReclaimRecountPayload({ reasonCode: "other", reasonExplanation: "   " }).ok).toBe(
      false,
    );

    expect(
      buildReclaimRecountPayload({
        reasonCode: "stalled_recount",
        reasonExplanation: "Worker off shift",
      }),
    ).toEqual({
      ok: true,
      payload: {
        reasonCode: "stalled_recount",
        reasonExplanation: "Worker off shift",
      },
    });
  });

  it("validates manual freeze hold layer payload and requires note when reasonCode is other", () => {
    expect(buildLayerManualHoldPayload({ reasonCode: "other", note: "" }).ok).toBe(false);
    expect(
      buildLayerManualHoldPayload({
        reasonCode: "damaged_rack_safety_hazard",
        note: "Forklift impact",
      }),
    ).toEqual({
      ok: true,
      payload: {
        reasonCode: "damaged_rack_safety_hazard",
        note: "Forklift impact",
      },
    });
  });

  it("builds manual_only vs full_unblock release payloads and detects coexisting audit holds", () => {
    expect(
      buildReleaseHoldPayload({
        mode: "manual_only",
        releaseReasonCode: "other",
        releaseNote: "",
      }).ok,
    ).toBe(false);

    expect(
      buildReleaseHoldPayload({
        mode: "manual_only",
        releaseReasonCode: "issue_resolved_repaired",
        releaseNote: "Rack welded",
      }),
    ).toEqual({
      ok: true,
      payload: {
        mode: "manual_only",
        releaseReasonCode: "issue_resolved_repaired",
        releaseNote: "Rack welded",
      },
    });

    expect(
      hasCoexistingAuditHold([
        {
          id: "h1",
          holdOrigin: "manual",
          isActive: true,
          reasonCode: "damaged_rack_safety_hazard",
        },
        {
          id: "h2",
          holdOrigin: "cycle_count",
          isActive: true,
          reasonCode: "inventory_discrepancy_cycle_count",
        },
      ]),
    ).toBe(true);
  });
});
