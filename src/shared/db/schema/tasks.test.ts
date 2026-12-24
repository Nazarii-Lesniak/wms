import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { expectedCommitments, stockLedgerEntries } from "./inventory";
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
    expect("sourceQualityStatus" in expectedCommitments).toBe(false);

    const ledgerConfig = getTableConfig(stockLedgerEntries);
    expect(
      ledgerConfig.uniqueConstraints.some(
        (constraint) => constraint.name === "uq_expected_commitments_warehouse_id_id",
      ),
    ).toBe(false);

    const tasksConfig = getTableConfig(warehouseTasks);
    const taskIndexNames = tasksConfig.indexes.map((item) => item.config.name);
    expect(taskIndexNames).toContain("uq_warehouse_tasks_single_active_per_worker");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_status_created");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_source_bin");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_target_bin");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_expected_commitment");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_sku");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_batch");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_source_receipt_batch");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_source_disposition");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_assigned_to_user");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_last_reclaimed_by");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_created_by");
  });

  it("promotes staged 02_alter_warehouse_tasks_for_audit SQL verbatim to live migrations/0044 and mirrors audit columns", () => {
    const pairs = [
      [
        "docs/features/cycle-counts-audit/migrations/02_alter_warehouse_tasks_for_audit.up.sql",
        "migrations/0044_alter_warehouse_tasks_for_audit.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/02_alter_warehouse_tasks_for_audit.down.sql",
        "migrations/0044_alter_warehouse_tasks_for_audit.down.sql",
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

    expect(warehouseTasks.claimToken.name).toBe("claim_token");
    expect(warehouseTasks.attemptNumber.name).toBe("attempt_number");
    expect(warehouseTasks.priorAuditorUserId.name).toBe("prior_auditor_user_id");

    const tasksConfig = getTableConfig(warehouseTasks);
    const taskIndexNames = tasksConfig.indexes.map((item) => item.config.name);
    expect(taskIndexNames).toContain("idx_warehouse_tasks_prior_auditor_user");
  });
});
