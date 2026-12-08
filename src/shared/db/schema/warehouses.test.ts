import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { warehouseInvitations, warehouseMemberships, warehouses } from "./warehouses";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("T2: warehouses, memberships, invitations, and FK migrations and Drizzle schema", () => {
  it("promotes staged 03-06 SQL migrations verbatim to live migrations/0004-0007", () => {
    const pairs = [
      [
        "docs/features/auth-warehouses-shell/migrations/03_create_warehouses.up.sql",
        "migrations/0004_create_warehouses.up.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/03_create_warehouses.down.sql",
        "migrations/0004_create_warehouses.down.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/04_create_warehouse_memberships.up.sql",
        "migrations/0005_create_warehouse_memberships.up.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/04_create_warehouse_memberships.down.sql",
        "migrations/0005_create_warehouse_memberships.down.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/05_create_warehouse_invitations.up.sql",
        "migrations/0006_create_warehouse_invitations.up.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/05_create_warehouse_invitations.down.sql",
        "migrations/0006_create_warehouse_invitations.down.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/06_add_users_last_visited_warehouse_fk.up.sql",
        "migrations/0007_add_users_last_visited_warehouse_fk.up.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/06_add_users_last_visited_warehouse_fk.down.sql",
        "migrations/0007_add_users_last_visited_warehouse_fk.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8");
      const liveSql = readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8");
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("exports typed Drizzle tables matching warehouses SQL tables", () => {
    expect(getTableName(warehouses)).toBe("warehouses");
    expect(getTableName(warehouseMemberships)).toBe("warehouse_memberships");
    expect(getTableName(warehouseInvitations)).toBe("warehouse_invitations");

    expect(warehouses.ownerId.name).toBe("owner_id");
    expect(warehouses.isSandbox.name).toBe("is_sandbox");
    expect(warehouseMemberships.grantedRoles.name).toBe("granted_roles");
    expect(warehouseMemberships.activeRole.name).toBe("active_role");
    expect(warehouseMemberships.isOwner.name).toBe("is_owner");
    expect(warehouseInvitations.tokenHash.name).toBe("token_hash");
    expect(warehouseInvitations.redeemedByUserId.name).toBe("redeemed_by_user_id");
  });
});
