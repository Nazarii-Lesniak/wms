import { describe, expect, it } from "vitest";
import * as warehousesFacade from "./index";

describe("T3: warehouses facade lockWarehouseForUpdate export", () => {
  it("exports lockWarehouseForUpdate on the public @/modules/warehouses facade (ADR-0003, ADR-0006)", () => {
    expect(typeof warehousesFacade.lockWarehouseForUpdate).toBe("function");
  });
});
