import { describe, expect, it } from "vitest";
import {
  type ActiveWorkItem,
  noopActiveWorkProvider,
  resolveActiveWorkBanner,
} from "./active-work-port";
import {
  FULL_GUIDE_CHAPTER_IDS,
  filterGlossaryEntries,
  GLOSSARY_TERM_ACRONYMS,
  GLOSSARY_TERM_IDS,
  getVisibleGuideChapterIds,
  resolveSystemGuideScope,
} from "./guide";
import {
  canCreateOwnedWarehouse,
  canLeaveWarehouse,
  canModifyMemberRoles,
  canRemoveMember,
  canReserveSeat,
  FREE_TIER_QUOTAS,
  matchesWarehouseNameVerbatim,
} from "./invariants";
import {
  canActivateRole,
  clampActiveRole,
  getVisibleCommandPaletteItems,
  getVisibleNavigationGroups,
  OPERATIONAL_ROLES,
  resolveHighestPriorityRole,
} from "./roles";
import { createWarehouseSchema, updateWarehouseSchema } from "./validation";

describe("T4: warehouses domain roles, quotas, invariants, and ActiveWorkProviderPort", () => {
  it("defines all 9 canonical operational roles in exact priority order", () => {
    expect(OPERATIONAL_ROLES).toEqual([
      "system_administrator",
      "warehouse_manager",
      "wms_operator",
      "receiver",
      "picker",
      "checker",
      "packer",
      "loader",
      "inventory_auditor",
    ]);
    expect(resolveHighestPriorityRole(["packer", "receiver", "inventory_auditor"])).toBe(
      "receiver",
    );
  });

  it("enforces owner full-role switching and invited-member clamping", () => {
    expect(
      canActivateRole({
        isOwner: true,
        grantedRoles: ["system_administrator"],
        targetRole: "picker",
      }),
    ).toBe(true);
    expect(
      canActivateRole({
        isOwner: false,
        grantedRoles: ["picker", "packer"],
        targetRole: "system_administrator",
      }),
    ).toBe(false);

    const clamped = clampActiveRole({
      isOwner: false,
      grantedRoles: ["packer", "receiver"],
      currentActiveRole: "picker",
    });
    expect(clamped).toEqual({ activeRole: "receiver", clamped: true });

    const ownerNotClamped = clampActiveRole({
      isOwner: true,
      grantedRoles: ["system_administrator"],
      currentActiveRole: "loader",
    });
    expect(ownerNotClamped).toEqual({ activeRole: "loader", clamped: false });
  });

  it("filters workspace navigation groups by active operational role", () => {
    const adminGroups = getVisibleNavigationGroups("system_administrator").map((g) => g.key);
    expect(adminGroups).toContain("workspace");
    expect(adminGroups).toContain("administration");

    const pickerGroups = getVisibleNavigationGroups("picker");
    expect(pickerGroups.map((g) => g.key)).toContain("workspace");
    expect(pickerGroups.map((g) => g.key)).toContain("operations");
    const pickerAdminItems =
      pickerGroups.find((g) => g.key === "administration")?.items.map((item) => item.key) ?? [];
    expect(pickerAdminItems).toEqual(["settings", "glossary"]);
    expect(pickerAdminItems).not.toContain("guide");

    const pickerPaletteKeys = getVisibleCommandPaletteItems("picker").map((item) => item.key);
    expect(pickerPaletteKeys).toContain("glossary");
    expect(pickerPaletteKeys).toContain("guide");

    for (const role of OPERATIONAL_ROLES) {
      const inventoryGroup = getVisibleNavigationGroups(role).find((g) => g.key === "inventory");
      const inventoryItem = inventoryGroup?.items.find((item) => item.key === "inventory");
      expect(inventoryItem?.availableInStep2).toBe(true);
    }
  });

  it("enforces Free-tier quotas, owner/last-admin guards, leave guard, and verbatim Danger Zone match", () => {
    expect(FREE_TIER_QUOTAS).toEqual({
      maxOwnedCustomWarehouses: 1,
      maxWarehouseSeats: 5,
      invitationTtlHours: 168,
    });

    expect(canCreateOwnedWarehouse(0).ok).toBe(true);
    expect(canCreateOwnedWarehouse(1).ok).toBe(false);
    expect(canReserveSeat(4).ok).toBe(true);
    expect(canReserveSeat(5).ok).toBe(false);

    expect(
      canModifyMemberRoles({
        targetIsOwner: true,
        nextGrantedRoles: ["picker"],
        remainingAdminCountAfterChange: 1,
      }).ok,
    ).toBe(false);

    expect(
      canModifyMemberRoles({
        targetIsOwner: false,
        nextGrantedRoles: [],
        remainingAdminCountAfterChange: 1,
      }).ok,
    ).toBe(false);

    expect(
      canModifyMemberRoles({
        targetIsOwner: false,
        nextGrantedRoles: ["picker"],
        remainingAdminCountAfterChange: 0,
      }).ok,
    ).toBe(false);

    expect(canRemoveMember({ targetIsOwner: true, remainingAdminCountAfterRemoval: 1 }).ok).toBe(
      false,
    );
    expect(canRemoveMember({ targetIsOwner: false, remainingAdminCountAfterRemoval: 0 }).ok).toBe(
      false,
    );
    expect(canRemoveMember({ targetIsOwner: false, remainingAdminCountAfterRemoval: 1 }).ok).toBe(
      true,
    );

    expect(canLeaveWarehouse({ isOwner: true }).ok).toBe(false);
    expect(canLeaveWarehouse({ isOwner: false }).ok).toBe(true);

    expect(matchesWarehouseNameVerbatim("Kyiv Hub", "Kyiv Hub")).toBe(true);
    expect(matchesWarehouseNameVerbatim("Kyiv Hub", "kyiv hub")).toBe(false);
    expect(matchesWarehouseNameVerbatim("Kyiv Hub", "Kyiv Hub ")).toBe(false);
  });

  it("resolves structured multi-role ActiveWorkItem[] excluding only the activeRole (AC-05)", async () => {
    const emptyWork = await noopActiveWorkProvider.getActiveWorkForMember("u1", "w1");
    expect(emptyWork).toEqual([]);
    expect(resolveActiveWorkBanner("picker", emptyWork)).toEqual([]);

    const recountItem: ActiveWorkItem = {
      kind: "recount_task",
      owningRole: "inventory_auditor",
      taskId: "01940000-0000-7000-8000-000000000901",
      binAddress: "STOR-01-02-1-A",
      shortId: "01940000",
      resumePath: "/w/w1/audit/recounts/01940000-0000-7000-8000-000000000901",
    };
    const cartItem: ActiveWorkItem = {
      kind: "virtual_cart",
      owningRole: "picker",
      resumePath: "/w/w1/tasks",
    };

    const allWork: readonly ActiveWorkItem[] = [recountItem, cartItem];
    expect(resolveActiveWorkBanner("warehouse_manager", allWork)).toEqual([recountItem, cartItem]);
    expect(resolveActiveWorkBanner("picker", allWork)).toEqual([recountItem]);
    expect(resolveActiveWorkBanner("inventory_auditor", allWork)).toEqual([cartItem]);
    expect("summary" in recountItem).toBe(false);
    expect("summary" in cartItem).toBe(false);
  });

  it("validates warehouse create and update payloads without timezone", () => {
    const created = createWarehouseSchema.safeParse({
      name: "  Kyiv Central Hub  ",
      address: "Kyiv, Ukraine",
    });
    expect(created.success).toBe(true);
    if (created.success) {
      expect(created.data).toEqual({
        name: "Kyiv Central Hub",
        address: "Kyiv, Ukraine",
      });
      expect("timezone" in created.data).toBe(false);
    }

    expect(createWarehouseSchema.safeParse({ name: "A" }).success).toBe(false);

    const updated = updateWarehouseSchema.safeParse({
      name: "Updated Hub",
      address: null,
    });
    expect(updated.success).toBe(true);
    if (updated.success) {
      expect(updated.data).toEqual({
        name: "Updated Hub",
        address: null,
      });
      expect("timezone" in updated.data).toBe(false);
    }
  });

  it("enables the audit navigation destination for all 9 operational roles", async () => {
    const { WORKSPACE_NAVIGATION_GROUPS, OPERATIONAL_ROLES } = await import("./roles");
    const inventoryGroup = WORKSPACE_NAVIGATION_GROUPS.find((g) => g.key === "inventory");
    const auditItem = inventoryGroup?.items.find((i) => i.key === "audit");
    expect(auditItem?.availableInStep2).toBe(true);
    expect(auditItem?.allowedRoles).toEqual(OPERATIONAL_ROLES);
  });

  it("scopes System Guide chapters strictly by live activeRole for all 9 roles and filters Glossary entries case-insensitively", () => {
    for (const fullRole of ["system_administrator", "warehouse_manager", "wms_operator"] as const) {
      expect(resolveSystemGuideScope(fullRole)).toBe("full_a_to_z");
      expect(getVisibleGuideChapterIds(fullRole)).toEqual(FULL_GUIDE_CHAPTER_IDS);
    }

    const floorExpectations = [
      ["receiver", "role_receiver"],
      ["picker", "role_picker"],
      ["checker", "role_checker"],
      ["packer", "role_packer"],
      ["loader", "role_loader"],
      ["inventory_auditor", "role_inventory_auditor"],
    ] as const;

    for (const [role, expectedChapter] of floorExpectations) {
      expect(resolveSystemGuideScope(role)).toBe("role_specific");
      expect(getVisibleGuideChapterIds(role)).toEqual([expectedChapter]);
    }

    const entries = GLOSSARY_TERM_IDS.map((id) => ({
      id,
      term: id === "fefo" ? "FEFO" : id,
      definition: id === "asn" ? "Вхідна поставка від постачальника" : `Definition of ${id}`,
      acronyms: GLOSSARY_TERM_ACRONYMS[id],
    }));

    expect(filterGlossaryEntries(entries, "").length).toBe(GLOSSARY_TERM_IDS.length);
    expect(filterGlossaryEntries(entries, "fefo").some((e) => e.id === "fefo")).toBe(true);
    expect(filterGlossaryEntries(entries, "ASN").some((e) => e.id === "asn")).toBe(true);
    expect(filterGlossaryEntries(entries, "постачальника").some((e) => e.id === "asn")).toBe(true);
    expect(filterGlossaryEntries(entries, "zzz_no_match_zzz")).toHaveLength(0);
  });
});
