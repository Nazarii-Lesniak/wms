import { describe, expect, it } from "vitest";
import { mapTaskActionError } from "./task-error-mapper";

describe("mapTaskActionError", () => {
  const tTasks = (key: string) => `tasks:${key}`;
  const tInventory = (key: string) => `inventory:${key}`;

  it("prioritizes inventory errorReason for weight and dimension conflicts", () => {
    expect(mapTaskActionError(tTasks, tInventory, "CONFLICT", "SKU_WEIGHT_REQUIRED_FOR_BIN")).toBe(
      "inventory:errors.skuWeightRequiredForBin",
    );
    expect(mapTaskActionError(tTasks, tInventory, "CONFLICT", "BIN_WEIGHT_CAPACITY_EXCEEDED")).toBe(
      "inventory:errors.binWeightCapacityExceeded",
    );
    expect(
      mapTaskActionError(tTasks, tInventory, "CONFLICT", "BIN_DIMENSION_CAPACITY_EXCEEDED"),
    ).toBe("inventory:errors.binDimensionCapacityExceeded");
  });

  it("falls back to task errorCode when errorReason is absent or unrecognized", () => {
    expect(mapTaskActionError(tTasks, tInventory, "CONFLICT")).toBe("tasks:errors.CONFLICT");
    expect(mapTaskActionError(tTasks, tInventory, "LOCATION_FROZEN", "UNKNOWN_REASON")).toBe(
      "tasks:errors.LOCATION_FROZEN",
    );
    expect(mapTaskActionError(tTasks, tInventory, "INTERNAL_ERROR")).toBe("tasks:errors.GENERIC");
  });
});
