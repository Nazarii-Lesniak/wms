import { describe, expect, it } from "vitest";
import {
  assertBlindRecountCanCancel,
  assertBlindRecountCanComplete,
  assertBlindRecountCanReclaim,
  TASK_RECLAIM_REASON_CODES,
  WAREHOUSE_TASK_ORIGINS,
} from "./putaway-state-machine";

describe("T5: blind_recount task origins, reclaim codes, and state guards", () => {
  it("supports cycle_count_campaign, recount_rejection, and stalled_recount", () => {
    expect(WAREHOUSE_TASK_ORIGINS).toContain("cycle_count_campaign");
    expect(WAREHOUSE_TASK_ORIGINS).toContain("recount_rejection");
    expect(TASK_RECLAIM_REASON_CODES).toContain("stalled_recount");
  });

  it("enforces matching claimToken and assignee on blind recount completion", () => {
    expect(
      assertBlindRecountCanComplete({
        taskType: "blind_recount",
        status: "in_progress",
        assignedToUserId: "u-1",
        actorUserId: "u-1",
        expectedClaimToken: "tok-1",
        providedClaimToken: "tok-stale",
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", details: { rule: "stale_claim_token" } },
    });

    expect(
      assertBlindRecountCanComplete({
        taskType: "blind_recount",
        status: "in_progress",
        assignedToUserId: "u-1",
        actorUserId: "u-1",
        expectedClaimToken: "tok-1",
        providedClaimToken: "tok-1",
      }),
    ).toEqual({ ok: true, value: undefined });
  });

  it("allows cancelling only open cycle_count_campaign recounts and reclaiming only in_progress recounts", () => {
    expect(
      assertBlindRecountCanCancel({
        taskType: "blind_recount",
        status: "open",
        sourceOrigin: "cycle_count_campaign",
      }).ok,
    ).toBe(true);

    expect(
      assertBlindRecountCanCancel({
        taskType: "blind_recount",
        status: "open",
        sourceOrigin: "recount_rejection",
      }),
    ).toMatchObject({ ok: false, error: { code: "CONFLICT" } });

    expect(
      assertBlindRecountCanReclaim({
        taskType: "blind_recount",
        status: "in_progress",
      }).ok,
    ).toBe(true);

    expect(
      assertBlindRecountCanReclaim({
        taskType: "blind_recount",
        status: "open",
      }),
    ).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
  });
});
