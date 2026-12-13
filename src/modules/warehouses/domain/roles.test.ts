import { describe, expect, it } from "vitest";
import { getVisibleNavigationGroups, OPERATIONAL_ROLES } from "./roles";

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
