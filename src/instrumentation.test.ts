import { describe, expect, it } from "vitest";
import { getVisibleNavigationGroups, UPCOMING_MODULE_SEGMENTS } from "@/modules/warehouses";
import { registerWorkspaceCrossModuleProviders } from "./instrumentation";

describe("T8: composition root and warehouses navigation/guards", () => {
  it("invokes registerWorkspaceCrossModuleProviders() and enables inbound/tasks navigation", () => {
    registerWorkspaceCrossModuleProviders();

    const upcomingSegments: readonly string[] = UPCOMING_MODULE_SEGMENTS;
    expect(upcomingSegments.includes("inbound")).toBe(false);
    expect(upcomingSegments.includes("tasks")).toBe(false);
    expect(upcomingSegments.includes("outbound")).toBe(false);

    const groups = getVisibleNavigationGroups("picker");
    const ops = groups.find((g) => g.key === "operations");
    const tasksItem = ops?.items.find((i) => i.segment === "tasks");
    expect(tasksItem?.availableInStep2).toBe(true);

    const managerGroups = getVisibleNavigationGroups("warehouse_manager");
    const managerOps = managerGroups.find((g) => g.key === "operations");
    const quarantineItem = managerOps?.items.find((i) => i.segment === "inbound/quarantine");
    expect(quarantineItem?.availableInStep2).toBe(true);
  });
});
