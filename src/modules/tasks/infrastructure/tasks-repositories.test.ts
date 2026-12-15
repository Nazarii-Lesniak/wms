import { describe, expect, it } from "vitest";
import {
  clampTaskCursorLimit,
  isSingleActiveTaskViolation,
  TaskQueryRepository,
  WarehouseTaskRepository,
} from "./index";

describe("T5: tasks infrastructure repositories", () => {
  it("exports repository classes and cursor limit clamping (<= 100)", () => {
    expect(typeof WarehouseTaskRepository).toBe("function");
    expect(typeof TaskQueryRepository).toBe("function");

    expect(clampTaskCursorLimit(undefined)).toBe(50);
    expect(clampTaskCursorLimit(0)).toBe(1);
    expect(clampTaskCursorLimit(250)).toBe(100);
    expect(clampTaskCursorLimit(30)).toBe(30);
  });

  it("maps 23505 on uq_warehouse_tasks_single_active_per_worker", () => {
    expect(
      isSingleActiveTaskViolation({
        code: "23505",
        constraint: "uq_warehouse_tasks_single_active_per_worker",
      }),
    ).toBe(true);
    expect(isSingleActiveTaskViolation({ code: "23505", constraint: "other" })).toBe(false);
    expect(isSingleActiveTaskViolation(null)).toBe(false);
  });
});
