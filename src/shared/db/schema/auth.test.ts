import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { accounts, authRateLimits, sessions, users, verifications } from "./auth";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("T1: auth core & rate-limit migrations and Drizzle schema", () => {
  it("promotes staged 01 and 02 SQL migrations verbatim to live migrations/0002 and 0003", () => {
    const pairs = [
      [
        "docs/features/auth-warehouses-shell/migrations/01_create_auth_core.up.sql",
        "migrations/0002_create_auth_core.up.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/01_create_auth_core.down.sql",
        "migrations/0002_create_auth_core.down.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/02_create_auth_rate_limits.up.sql",
        "migrations/0003_create_auth_rate_limits.up.sql",
      ],
      [
        "docs/features/auth-warehouses-shell/migrations/02_create_auth_rate_limits.down.sql",
        "migrations/0003_create_auth_rate_limits.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8");
      const liveSql = readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8");
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("exports typed Drizzle tables matching the promoted auth SQL tables", () => {
    expect(getTableName(users)).toBe("users");
    expect(getTableName(sessions)).toBe("sessions");
    expect(getTableName(accounts)).toBe("accounts");
    expect(getTableName(verifications)).toBe("verifications");
    expect(getTableName(authRateLimits)).toBe("auth_rate_limits");

    expect(users.emailVerified.name).toBe("email_verified");
    expect(users.displayName.name).toBe("display_name");
    expect(users.lastVisitedWarehouseId.name).toBe("last_visited_warehouse_id");
    expect(accounts.providerId.name).toBe("provider_id");
    expect(accounts.accountId.name).toBe("account_id");
    expect(authRateLimits.keyHash.name).toBe("key_hash");
    expect(authRateLimits.windowStart.name).toBe("window_start");
    expect(authRateLimits.attemptCount.name).toBe("attempt_count");
  });
});
