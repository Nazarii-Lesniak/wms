import { describe, expect, it } from "vitest";
import { getVisibleNavigationGroups, OPERATIONAL_ROLES } from "./roles";

describe("T3: topology navigation visibility across all 9 operational roles", () => {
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
});
