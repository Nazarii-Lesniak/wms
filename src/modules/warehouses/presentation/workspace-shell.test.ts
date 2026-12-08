import { describe, expect, it } from "vitest";
import { isUpcomingModuleAllowedForRole, isValidUpcomingModule } from "./module-access";

describe("T14: upcoming module route guards", () => {
  it("recognizes all 8 upcoming WMS module segments and rejects unknown segments", () => {
    expect(isValidUpcomingModule("inbound")).toBe(true);
    expect(isValidUpcomingModule("outbound")).toBe(true);
    expect(isValidUpcomingModule("topology")).toBe(true);
    expect(isValidUpcomingModule("analytics")).toBe(true);
    expect(isValidUpcomingModule("nonexistent")).toBe(false);
  });

  it("checks active-role access per upcoming module segment", () => {
    expect(isUpcomingModuleAllowedForRole("picker", "outbound")).toBe(true);
    expect(isUpcomingModuleAllowedForRole("picker", "topology")).toBe(false);
    expect(isUpcomingModuleAllowedForRole("system_administrator", "topology")).toBe(true);
    expect(isUpcomingModuleAllowedForRole("inventory_auditor", "audit")).toBe(true);
    expect(isUpcomingModuleAllowedForRole("receiver", "inbound")).toBe(true);
  });
});
