import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

const EXPECTED_INDEXES = [
  "idx_stock_ledger_entries_warehouse_movement_created",
  "idx_warehouse_tasks_warehouse_type_status_completed",
  "idx_bin_freeze_holds_warehouse_origin_placed",
  "idx_outbound_orders_warehouse_shipped_at",
] as const;

describe("T3: composite analytics indexes migration 0053", () => {
  it("promotes staged 03 SQL migration verbatim to live migrations/0053", () => {
    const pairs = [
      [
        "docs/features/sandbox-dashboards/migrations/03_create_analytics_composite_indexes.up.sql",
        "migrations/0053_create_analytics_composite_indexes.up.sql",
      ],
      [
        "docs/features/sandbox-dashboards/migrations/03_create_analytics_composite_indexes.down.sql",
        "migrations/0053_create_analytics_composite_indexes.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8");
      const liveSql = readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8");
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("creates and drops all 4 composite analytics indexes", () => {
    const upSql = readFileSync(
      path.join(REPO_ROOT, "migrations/0053_create_analytics_composite_indexes.up.sql"),
      "utf8",
    );
    const downSql = readFileSync(
      path.join(REPO_ROOT, "migrations/0053_create_analytics_composite_indexes.down.sql"),
      "utf8",
    );

    for (const indexName of EXPECTED_INDEXES) {
      expect(upSql).toContain(indexName);
      expect(downSql).toContain(indexName);
    }
  });
});
