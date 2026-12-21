import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { asnLines, asns, inboundReceiptBatches, quarantineDispositions } from "./inbound";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function normalizeLineEndings(value: string): string {
  return value.replaceAll("\r\n", "\n");
}

describe("T1: inbound SQL migrations and Drizzle schema", () => {
  it("promotes staged 01-07 SQL migrations verbatim to live migrations/0026-0032", () => {
    const pairs = [
      [
        "docs/features/inbound-receiving/migrations/01_alter_auth_rate_limits_add_inbound_tasks_scope.up.sql",
        "migrations/0026_alter_auth_rate_limits_add_inbound_tasks_scope.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/01_alter_auth_rate_limits_add_inbound_tasks_scope.down.sql",
        "migrations/0026_alter_auth_rate_limits_add_inbound_tasks_scope.down.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/02_alter_stock_ledger_entries_for_quality_conversion.up.sql",
        "migrations/0027_alter_stock_ledger_entries_for_quality_conversion.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/02_alter_stock_ledger_entries_for_quality_conversion.down.sql",
        "migrations/0027_alter_stock_ledger_entries_for_quality_conversion.down.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/03_alter_expected_commitments_add_warehouse_id_unique.up.sql",
        "migrations/0028_alter_expected_commitments_add_warehouse_id_unique.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/03_alter_expected_commitments_add_warehouse_id_unique.down.sql",
        "migrations/0028_alter_expected_commitments_add_warehouse_id_unique.down.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/04_create_asns.up.sql",
        "migrations/0029_create_asns.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/04_create_asns.down.sql",
        "migrations/0029_create_asns.down.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/05_create_asn_lines.up.sql",
        "migrations/0030_create_asn_lines.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/05_create_asn_lines.down.sql",
        "migrations/0030_create_asn_lines.down.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/06_create_inbound_receipt_batches.up.sql",
        "migrations/0031_create_inbound_receipt_batches.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/06_create_inbound_receipt_batches.down.sql",
        "migrations/0031_create_inbound_receipt_batches.down.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/07_create_quarantine_dispositions.up.sql",
        "migrations/0032_create_quarantine_dispositions.up.sql",
      ],
      [
        "docs/features/inbound-receiving/migrations/07_create_quarantine_dispositions.down.sql",
        "migrations/0032_create_quarantine_dispositions.down.sql",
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

  it("exports typed Drizzle tables matching inbound SQL tables", () => {
    expect(getTableName(asns)).toBe("asns");
    expect(getTableName(asnLines)).toBe("asn_lines");
    expect(getTableName(inboundReceiptBatches)).toBe("inbound_receipt_batches");
    expect(getTableName(quarantineDispositions)).toBe("quarantine_dispositions");

    expect(asns.asnNumber.name).toBe("asn_number");
    expect(asns.discrepancyReasonCode.name).toBe("discrepancy_reason_code");
    expect(asns.closureReasonCode.name).toBe("closure_reason_code");
    expect(asnLines.expectedQuantity.name).toBe("expected_quantity");
    expect(inboundReceiptBatches.idempotencyKey.name).toBe("idempotency_key");
    expect(inboundReceiptBatches.autoQuarantinedReason.name).toBe("auto_quarantined_reason");
    expect(quarantineDispositions.sourceQualityStatus.name).toBe("source_quality_status");
  });
});
