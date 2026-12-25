import { describe, expect, it } from "vitest";
import {
  getVisibleCommandPaletteItems,
  getVisibleNavigationGroups,
  OPERATIONAL_ROLES,
} from "./roles";

describe("T3: topology, catalog, and partners navigation visibility across all 9 operational roles", () => {
  it("enables the active topology navigation entry for all 9 operational roles (AC-13)", () => {
    for (const role of OPERATIONAL_ROLES) {
      const groups = getVisibleNavigationGroups(role);
      const inventoryGroup = groups.find((group) => group.key === "inventory");
      const topologyItem = inventoryGroup?.items.find((item) => item.key === "topology");

      expect(topologyItem, `Missing topology item for role ${role}`).toBeDefined();
      expect(topologyItem?.availableInStep2).toBe(true);
      expect(topologyItem?.allowedRoles).toEqual(OPERATIONAL_ROLES);
    }
  });

  it("enables active catalog and partners navigation for all 9 operational roles", () => {
    for (const role of OPERATIONAL_ROLES) {
      const groups = getVisibleNavigationGroups(role);
      const inventoryGroup = groups.find((group) => group.key === "inventory");
      const catalogItem = inventoryGroup?.items.find((item) => item.key === "catalog");
      const partnersItem = inventoryGroup?.items.find((item) => item.key === "partners");

      expect(catalogItem, `Missing catalog item for role ${role}`).toBeDefined();
      expect(catalogItem?.availableInStep2).toBe(true);
      expect(catalogItem?.allowedRoles).toEqual(OPERATIONAL_ROLES);

      expect(partnersItem, `Missing partners item for role ${role}`).toBeDefined();
      expect(partnersItem?.availableInStep2).toBe(true);
      expect(partnersItem?.allowedRoles).toEqual(OPERATIONAL_ROLES);
    }
  });
});

describe("CommandPalette RBAC navigation registry (AC-08, AC-09)", () => {
  it("keeps settings visible for all 9 roles while keeping nested sub-pages out of sidebar", () => {
    for (const role of OPERATIONAL_ROLES) {
      const sidebarKeys = getVisibleNavigationGroups(role).flatMap((group) =>
        group.items.map((item) => item.key),
      );
      expect(sidebarKeys).toContain("settings");
      expect(sidebarKeys).not.toContain("inventoryLedger");
      expect(sidebarKeys).not.toContain("putawayRules");
      expect(sidebarKeys).not.toContain("auditAdjustments");
      expect(sidebarKeys).not.toContain("auditRecounts");
    }
  });

  it("filters nested sub-pages strictly by activeRole", () => {
    const auditorKeys = getVisibleCommandPaletteItems("inventory_auditor").map((item) => item.key);
    expect(auditorKeys).toContain("auditRecounts");
    expect(auditorKeys).toContain("settings");
    expect(auditorKeys).not.toContain("inventoryLedger");
    expect(auditorKeys).not.toContain("putawayRules");
    expect(auditorKeys).not.toContain("auditAdjustments");
    expect(auditorKeys).not.toContain("quarantine");
    expect(auditorKeys).not.toContain("analytics");
    expect(auditorKeys).not.toContain("staff");

    const pickerKeys = getVisibleCommandPaletteItems("picker").map((item) => item.key);
    expect(pickerKeys).toContain("inventoryLedger");
    expect(pickerKeys).toContain("putawayRules");
    expect(pickerKeys).not.toContain("auditAdjustments");
    expect(pickerKeys).not.toContain("quarantine");

    const managerKeys = getVisibleCommandPaletteItems("warehouse_manager").map((item) => item.key);
    expect(managerKeys).toContain("quarantine");
    expect(managerKeys).toContain("auditAdjustments");
    expect(managerKeys).toContain("auditRecounts");
    expect(managerKeys).toContain("analytics");
    expect(managerKeys).not.toContain("staff");
  });
});
