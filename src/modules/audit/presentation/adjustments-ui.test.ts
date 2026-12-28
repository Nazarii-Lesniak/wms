import { describe, expect, it } from "vitest";
import {
  buildApproveAdjustmentPayload,
  buildRejectAdjustmentPayload,
} from "./adjustment-review-client";
import { isAdjustmentRedactedForRole } from "./adjustments-queue-client";
import { parseAdjustmentsSearchParams } from "./search-params";

describe("adjustments-ui (T17)", () => {
  it("parses adjustment queue search params and detects auditor redaction", () => {
    expect(parseAdjustmentsSearchParams({ status: "pending_review", binId: "bin-1" })).toEqual({
      status: "pending_review",
      binId: "bin-1",
      after: undefined,
    });
    expect(isAdjustmentRedactedForRole("inventory_auditor")).toBe(true);
    expect(isAdjustmentRedactedForRole("warehouse_manager")).toBe(false);
  });

  it("builds strict whole-Bin approve payload with zero partial-line keys", () => {
    const payload = buildApproveAdjustmentPayload({
      defaultQuarantineBinId: "q-bin-1",
      lineQuarantineBinOverrides: [{ lineId: "line-1", targetQuarantineBinId: "q-bin-2" }],
      findingQuarantineBinOverrides: [],
      selfApprovalReasonCode: "sole_active_supervisor_override",
      selfApprovalExplanation: "Only active supervisor on shift",
    });
    expect("selectedLineIds" in payload).toBe(false);
    expect(payload.defaultQuarantineBinId).toBe("q-bin-1");
    expect(payload.lineQuarantineBinOverrides).toHaveLength(1);
    expect(payload.selfApprovalReasonCode).toBe("sole_active_supervisor_override");
  });

  it("validates reject payload requiring explanation when rejectionReasonCode is other", () => {
    expect(
      buildRejectAdjustmentPayload({
        rejectionReasonCode: "other",
        rejectionReasonExplanation: " ",
      }).ok,
    ).toBe(false);

    expect(
      buildRejectAdjustmentPayload({
        rejectionReasonCode: "count_suspected_error",
        rejectionReasonExplanation: "",
      }),
    ).toEqual({
      ok: true,
      payload: {
        rejectionReasonCode: "count_suspected_error",
        rejectionReasonExplanation: null,
      },
    });
  });
});
