import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { stockLedgerEntries } from "./inventory";
import { warehouseTasks } from "./tasks";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function normalizeLineEndings(value: string): string {
  return value.replaceAll("\r\n", "\n");
}

describe("T1: tasks SQL migration and Drizzle schema", () => {
  it("promotes staged 08 SQL migration verbatim to live migrations/0033", () => {
    const pairs = [
      [
        "docs/features/inbound-receiving/migrations/08_create_warehouse_tasks.up.sql",
        "migrations/0033_create_warehouse_tasks.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/08_create_warehouse_tasks.down.sql",
        "migrations/0033_create_warehouse_tasks.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = normalizeLineEndings(
        readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8"),
      );
      const liveSql = normalizeLineEndings(
        readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8"),
      );
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("exports typed Drizzle table matching warehouse_tasks and stock_ledger_entries extensions", () => {
    expect(getTableName(warehouseTasks)).toBe("warehouse_tasks");
    expect(warehouseTasks.needsTargetBin.name).toBe("needs_target_bin");
    expect(warehouseTasks.sourceOrigin.name).toBe("source_origin");
    expect(warehouseTasks.expectedCommitmentId.name).toBe("expected_commitment_id");
    expect(warehouseTasks.assignedToUserId.name).toBe("assigned_to_user_id");
    expect(warehouseTasks.overrideReasonCode.name).toBe("override_reason_code");
    expect(warehouseTasks.lastReclaimReasonCode.name).toBe("last_reclaim_reason_code");

    expect(stockLedgerEntries.sourceQualityStatus.name).toBe("source_quality_status");
  });
});
