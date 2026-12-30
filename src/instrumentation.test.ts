import { describe, expect, it, vi } from "vitest";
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

  it("persists all 12 registered cross-module providers across isolated module caches (Turbopack SSR/runtime split)", async () => {
    const { ALL_CROSS_MODULE_PROVIDER_KEYS, clearCrossModuleProviders, hasCrossModuleProvider } =
      await import("@/shared/runtime");
    clearCrossModuleProviders();

    registerWorkspaceCrossModuleProviders();

    for (const key of ALL_CROSS_MODULE_PROVIDER_KEYS) {
      expect(hasCrossModuleProvider(key), `expected provider key '${key}' to be registered`).toBe(
        true,
      );
    }

    // Simulate a separate Turbopack runtime chunk with its own moduleCache = new Map()
    vi.resetModules();

    const [
      { buildDefaultInboundPorts },
      { noopInboundTaskCreationPort },
      { buildDefaultTasksPorts },
      { buildDefaultTopologyPorts, noopBinOccupancyProvider, noopInventoryFreezeRedirectProvider },
      { buildDefaultWarehousesPorts, noopActiveWorkProvider },
    ] = await Promise.all([
      import("@/modules/inbound/service"),
      import("@/modules/inbound/application/ports"),
      import("@/modules/tasks/service"),
      import("@/modules/topology/service"),
      import("@/modules/warehouses/service"),
    ]);

    const inboundPorts = buildDefaultInboundPorts();
    expect(inboundPorts.taskCreation).not.toBe(noopInboundTaskCreationPort);
    expect(typeof inboundPorts.taskCreation.findSpawnedTaskByReceiptBatchInTx).toBe("function");

    const tasksPorts = buildDefaultTasksPorts();
    expect(tasksPorts.outboundLifecycle).toBeDefined();
    expect(typeof tasksPorts.outboundLifecycle?.onPickTaskClaimedInTx).toBe("function");

    const topologyPorts = buildDefaultTopologyPorts();
    expect(topologyPorts.occupancyProvider).not.toBe(noopBinOccupancyProvider);
    expect(topologyPorts.inventoryFreezeRedirectProvider).not.toBe(
      noopInventoryFreezeRedirectProvider,
    );

    const warehousesPorts = buildDefaultWarehousesPorts();
    expect(warehousesPorts.activeWorkProvider).not.toBe(noopActiveWorkProvider);
  });
});
