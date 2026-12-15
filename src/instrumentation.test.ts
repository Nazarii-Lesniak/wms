import { describe, expect, it } from "vitest";
import { getVisibleNavigationGroups } from "@/modules/warehouses";
import { registerWorkspaceCrossModuleProviders } from "./instrumentation";

describe("T8: composition root and warehouses navigation/guards", () => {
  it("exports registerWorkspaceCrossModuleProviders() and enables inbound/tasks navigation", () => {
    expect(typeof registerWorkspaceCrossModuleProviders).toBe("function");

    const groups = getVisibleNavigationGroups("picker");
    const ops = groups.find((g) => g.key === "operations");
    const tasksItem = ops?.items.find((i) => i.segment === "tasks");
    expect(tasksItem?.availableInStep2).toBe(true);
  });
});
