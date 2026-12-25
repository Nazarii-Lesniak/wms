import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { warehouses } from "./warehouses";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("T1: warehouses sandbox lifecycle migration 0051 and Drizzle schema", () => {
  it("promotes staged 01 SQL migration verbatim to live migrations/0051", () => {
    const pairs = [
      [
        "docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.up.sql",
        "migrations/0051_alter_warehouses_sandbox_lifecycle.up.sql",
      ],
      [
        "docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.down.sql",
        "migrations/0051_alter_warehouses_sandbox_lifecycle.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8");
      const liveSql = readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8");
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("exposes sandboxSeededAt, chk_warehouses_sandbox_seeded_at, and uq_warehouses_one_sandbox_per_owner in Drizzle schema", () => {
    expect(warehouses.sandboxSeededAt.name).toBe("sandbox_seeded_at");

    const tableConfig = getTableConfig(warehouses);
    const checkNames = tableConfig.checks.map((checkItem) => checkItem.name);
    const indexNames = tableConfig.indexes.map((indexItem) => indexItem.config.name);

    expect(checkNames).toContain("chk_warehouses_sandbox_seeded_at");
    expect(indexNames).toContain("uq_warehouses_one_sandbox_per_owner");
  });
});
