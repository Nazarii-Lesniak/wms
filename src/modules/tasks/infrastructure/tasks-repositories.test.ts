import { describe, expect, it } from "vitest";
import {
  clampTaskCursorLimit,
  isSingleActiveTaskViolation,
} from "./index";

describe("T5: tasks infrastructure repositories", () => {
  it("clamps cursor limits into [1, 100] with default 50", () => {
    expect(clampTaskCursorLimit(undefined)).toBe(50);
    expect(clampTaskCursorLimit(Number.NaN)).toBe(50);
    expect(clampTaskCursorLimit(0)).toBe(1);
    expect(clampTaskCursorLimit(-5)).toBe(1);
    expect(clampTaskCursorLimit(250)).toBe(100);
    expect(clampTaskCursorLimit(30.7)).toBe(30);
  });

  it("maps 23505 on uq_warehouse_tasks_single_active_per_worker directly and via DrizzleQueryError.cause", () => {
    expect(
      isSingleActiveTaskViolation({
        code: "23505",
        constraint: "uq_warehouse_tasks_single_active_per_worker",
      }),
    ).toBe(true);
    expect(
      isSingleActiveTaskViolation(
        Object.assign(new Error("Failed query"), {
          cause: { code: "23505", constraint: "uq_warehouse_tasks_single_active_per_worker" },
        }),
      ),
    ).toBe(true);
    expect(isSingleActiveTaskViolation({ code: "23505", constraint: "other" })).toBe(false);
    expect(isSingleActiveTaskViolation(null)).toBe(false);
  });
});
