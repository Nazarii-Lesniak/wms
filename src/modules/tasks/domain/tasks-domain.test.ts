import { describe, expect, it } from "vitest";
import {
  assertTaskCanAbort,
  assertTaskCanClaim,
  assertTaskCanComplete,
  assertTaskCanOverrideTarget,
  assertTaskCanPickup,
  assertTaskCanReclaim,
  validateTaskReasonCode,
} from "./index";

describe("T2: tasks domain state machine & invariants", () => {
  it("enforces single active claim per worker and open->in_progress transition (AC-09, AC-10)", () => {
    expect(
      assertTaskCanClaim({
        taskStatus: "open",
        assignedToUserId: null,
        actorAlreadyHasActiveTask: false,
      }).ok,
    ).toBe(true);

    expect(
      assertTaskCanClaim({
        taskStatus: "in_progress",
        assignedToUserId: "user-2",
        actorAlreadyHasActiveTask: false,
      }).ok,
    ).toBe(false);

    expect(
      assertTaskCanClaim({
        taskStatus: "open",
        assignedToUserId: null,
        actorAlreadyHasActiveTask: true,
      }).ok,
    ).toBe(false);
  });

  it("enforces pickup, complete, override, abort, and reclaim invariants (AC-09, AC-10, AC-11)", () => {
    expect(
      assertTaskCanPickup({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        actorUserId: "user-1",
        pickedUpAt: null,
      }).ok,
    ).toBe(true);

    expect(
      assertTaskCanPickup({
        taskStatus: "in_progress",
        assignedToUserId: "user-2",
        actorUserId: "user-1",
        pickedUpAt: null,
      }).ok,
    ).toBe(false);

    expect(
      assertTaskCanComplete({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        actorUserId: "user-1",
        pickedUpAt: new Date("2026-12-15T10:00:00Z"),
        needsTargetBin: false,
        targetBinId: "bin-1",
      }).ok,
    ).toBe(true);

    // Cannot complete before pickup or when needsTargetBin is true
    expect(
      assertTaskCanComplete({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        actorUserId: "user-1",
        pickedUpAt: null,
        needsTargetBin: false,
        targetBinId: "bin-1",
      }).ok,
    ).toBe(false);

    expect(
      assertTaskCanComplete({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        actorUserId: "user-1",
        pickedUpAt: new Date("2026-12-15T10:00:00Z"),
        needsTargetBin: true,
        targetBinId: null,
      }).ok,
    ).toBe(false);

    // Override & reclaim require valid reason codes
    expect(
      assertTaskCanOverrideTarget({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        actorUserId: "user-1",
      }).ok,
    ).toBe(true);

    expect(
      assertTaskCanAbort({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        actorUserId: "user-1",
      }).ok,
    ).toBe(true);

    expect(assertTaskCanReclaim({ taskStatus: "in_progress" }).ok).toBe(true);
    expect(assertTaskCanReclaim({ taskStatus: "open" }).ok).toBe(false);

    expect(
      validateTaskReasonCode({
        kind: "override",
        reasonCode: "other",
        reasonExplanation: "",
      }).ok,
    ).toBe(false);

    expect(
      validateTaskReasonCode({
        kind: "reclaim",
        reasonCode: "worker_off_shift",
        reasonExplanation: null,
      }).ok,
    ).toBe(true);
  });

  it("enforces outbound pick/putback task types, bound_pending block, and cart-origin abort prohibition (AC-13b)", () => {
    expect(
      assertTaskCanClaim({
        taskStatus: "bound_pending",
        assignedToUserId: "user-1",
        actorAlreadyHasActiveTask: false,
      }).ok,
    ).toBe(false);

    const cartAbort = assertTaskCanAbort({
      taskType: "putback",
      sourceOrigin: "outbound_cancel_cart",
      taskStatus: "in_progress",
      assignedToUserId: "user-1",
      actorUserId: "user-1",
    });
    expect(cartAbort.ok).toBe(false);
    if (!cartAbort.ok) {
      expect(cartAbort.error.code).toBe("CONFLICT");
    }

    const stagingAbort = assertTaskCanAbort({
      taskType: "putback",
      sourceOrigin: "outbound_cancel_staging",
      taskStatus: "in_progress",
      assignedToUserId: "user-1",
      actorUserId: "user-1",
    });
    expect(stagingAbort.ok).toBe(true);
  });
});
