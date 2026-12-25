import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { authRateLimits } from "./auth";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("T2: auth_rate_limits scopes migration 0052 and Drizzle schema", () => {
  it("promotes staged 02 SQL migration verbatim to live migrations/0052", () => {
    const pairs = [
      [
        "docs/features/sandbox-dashboards/migrations/02_alter_auth_rate_limits_add_sandbox_analytics_scopes.up.sql",
        "migrations/0052_alter_auth_rate_limits_add_sandbox_analytics_scopes.up.sql",
      ],
      [
        "docs/features/sandbox-dashboards/migrations/02_alter_auth_rate_limits_add_sandbox_analytics_scopes.down.sql",
        "migrations/0052_alter_auth_rate_limits_add_sandbox_analytics_scopes.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8");
      const liveSql = readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8");
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("includes all 9 scopes in Drizzle authRateLimits chk_auth_rate_limits_scope", () => {
    const tableConfig = getTableConfig(authRateLimits);
    const scopeCheck = tableConfig.checks.find(
      (checkItem) => checkItem.name === "chk_auth_rate_limits_scope",
    );
    expect(scopeCheck).toBeDefined();

    const authSchemaSource = readFileSync(
      path.join(REPO_ROOT, "src/shared/db/schema/auth.ts"),
      "utf8",
    );
    for (const scope of [
      "sign_in_pair",
      "sign_in_ip",
      "sign_up_ip",
      "direct_add_user",
      "inbound_tasks_write",
      "outbound_write",
      "sandbox_reset_short",
      "sandbox_reset_daily",
      "analytics_manual_refresh",
    ]) {
      expect(authSchemaSource).toContain(`'${scope}'`);
    }
  });
});
