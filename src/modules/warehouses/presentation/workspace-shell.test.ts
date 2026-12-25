import { describe, expect, it } from "vitest";
import { resolveWorkspaceNoticeKey } from "./error-mapping";
import { isUpcomingModuleAllowedForRole, isValidUpcomingModule } from "./module-access";

describe("T14: upcoming module route guards", () => {
  it("recognizes remaining upcoming WMS module segments and excludes implemented topology/inbound/tasks/outbound (AC-13)", () => {
    expect(isValidUpcomingModule("inbound")).toBe(false);
    expect(isValidUpcomingModule("tasks")).toBe(false);
    expect(isValidUpcomingModule("outbound")).toBe(false);
    expect(isValidUpcomingModule("topology")).toBe(false);
    expect(isValidUpcomingModule("analytics")).toBe(false);
    expect(isValidUpcomingModule("inventory")).toBe(true);
    expect(isValidUpcomingModule("nonexistent")).toBe(false);
  });

  it("checks active-role access per upcoming module segment", () => {
    expect(isUpcomingModuleAllowedForRole("inventory_auditor", "audit")).toBe(true);
    expect(isUpcomingModuleAllowedForRole("warehouse_manager", "inventory")).toBe(true);
  });

  it("maps sandbox_reset notice key for post-reset confirmation toast", () => {
    expect(resolveWorkspaceNoticeKey("sandbox_reset")).toBe("sandbox.resetSuccess");
  });
});
