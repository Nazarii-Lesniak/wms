import { describe, expect, it } from "vitest";
import { isUpcomingModuleAllowedForRole, isValidUpcomingModule } from "./module-access";

describe("T14: upcoming module route guards", () => {
  it("recognizes remaining upcoming WMS module segments and excludes implemented topology/inbound/tasks (AC-13)", () => {
    expect(isValidUpcomingModule("inbound")).toBe(false);
    expect(isValidUpcomingModule("tasks")).toBe(false);
    expect(isValidUpcomingModule("outbound")).toBe(true);
    expect(isValidUpcomingModule("topology")).toBe(false);
    expect(isValidUpcomingModule("analytics")).toBe(true);
    expect(isValidUpcomingModule("nonexistent")).toBe(false);
  });

  it("checks active-role access per upcoming module segment", () => {
    expect(isUpcomingModuleAllowedForRole("picker", "outbound")).toBe(true);
    expect(isUpcomingModuleAllowedForRole("inventory_auditor", "audit")).toBe(true);
    expect(isUpcomingModuleAllowedForRole("warehouse_manager", "analytics")).toBe(true);
  });
});
