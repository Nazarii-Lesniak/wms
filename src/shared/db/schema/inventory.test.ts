import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  expectedCommitments,
  inventoryWriteRateLimitEvents,
  putawayRules,
  stockLedgerEntries,
  stockQuants,
} from "./inventory";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function normalizeLineEndings(value: string): string {
  return value.replaceAll("\r\n", "\n");
}

describe("T1: inventory SQL migrations and Drizzle schema", () => {
  it("promotes staged 01-05 SQL migrations verbatim to live migrations/0021-0025", () => {
    const pairs = [
      [
        "docs/features/inventory-ledger/migrations/01_create_putaway_rules.up.sql",
        "migrations/0021_create_putaway_rules.up.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/01_create_putaway_rules.down.sql",
        "migrations/0021_create_putaway_rules.down.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/02_create_stock_quants.up.sql",
        "migrations/0022_create_stock_quants.up.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/02_create_stock_quants.down.sql",
        "migrations/0022_create_stock_quants.down.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/03_create_stock_ledger_entries.up.sql",
        "migrations/0023_create_stock_ledger_entries.up.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/03_create_stock_ledger_entries.down.sql",
        "migrations/0023_create_stock_ledger_entries.down.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/04_create_expected_commitments.up.sql",
        "migrations/0024_create_expected_commitments.up.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/04_create_expected_commitments.down.sql",
        "migrations/0024_create_expected_commitments.down.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/05_create_inventory_write_rate_limit_events.up.sql",
        "migrations/0025_create_inventory_write_rate_limit_events.up.sql",
      ],
      [
        "docs/features/inventory-ledger/migrations/05_create_inventory_write_rate_limit_events.down.sql",
        "migrations/0025_create_inventory_write_rate_limit_events.down.sql",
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

  it("exports typed Drizzle tables matching inventory SQL tables", () => {
    expect(getTableName(putawayRules)).toBe("putaway_rules");
    expect(getTableName(stockQuants)).toBe("stock_quants");
    expect(getTableName(stockLedgerEntries)).toBe("stock_ledger_entries");
    expect(getTableName(expectedCommitments)).toBe("expected_commitments");
    expect(getTableName(inventoryWriteRateLimitEvents)).toBe("inventory_write_rate_limit_events");

    expect(putawayRules.warehouseId.name).toBe("warehouse_id");
    expect(putawayRules.ruleKind.name).toBe("rule_kind");
    expect(putawayRules.staticBinId.name).toBe("static_bin_id");
    expect(putawayRules.skuCategoryId.name).toBe("sku_category_id");
    expect(putawayRules.targetZoneId.name).toBe("target_zone_id");
    expect(putawayRules.minTierLevel.name).toBe("min_tier_level");
    expect(putawayRules.maxTierLevel.name).toBe("max_tier_level");
    expect(putawayRules.allowMixedSku.name).toBe("allow_mixed_sku");
    expect(putawayRules.allowMixedBatch.name).toBe("allow_mixed_batch");
    expect(putawayRules.priorityRank.name).toBe("priority_rank");
    expect(putawayRules.isActive.name).toBe("is_active");

    expect(stockQuants.locationType.name).toBe("location_type");
    expect(stockQuants.locationId.name).toBe("location_id");
    expect(stockQuants.qualityStatus.name).toBe("quality_status");
    expect(stockQuants.quantityOnHand.name).toBe("quantity_on_hand");
    expect(stockQuants.quantityAllocated.name).toBe("quantity_allocated");
    expect(stockQuants.quantityExpected.name).toBe("quantity_expected");
    expect(stockQuants.earliestReceiptAt.name).toBe("earliest_receipt_at");

    expect(stockLedgerEntries.fromLocationType.name).toBe("from_location_type");
    expect(stockLedgerEntries.fromLocationId.name).toBe("from_location_id");
    expect(stockLedgerEntries.toLocationType.name).toBe("to_location_type");
    expect(stockLedgerEntries.toLocationId.name).toBe("to_location_id");
    expect(stockLedgerEntries.movementKind.name).toBe("movement_kind");
    expect(stockLedgerEntries.reasonCode.name).toBe("reason_code");
    expect(stockLedgerEntries.reasonExplanation.name).toBe("reason_explanation");
    expect(stockLedgerEntries.putawayRuleId.name).toBe("putaway_rule_id");
    expect(stockLedgerEntries.operationReference.name).toBe("operation_reference");
    expect(stockLedgerEntries.actorUserId.name).toBe("actor_user_id");

    expect(expectedCommitments.binId.name).toBe("bin_id");
    expect(expectedCommitments.putawayRuleId.name).toBe("putaway_rule_id");
    expect(expectedCommitments.sourceReference.name).toBe("source_reference");
    expect(expectedCommitments.isUnplaced.name).toBe("is_unplaced");
    expect(expectedCommitments.createdByUserId.name).toBe("created_by_user_id");

    expect(inventoryWriteRateLimitEvents.warehouseId.name).toBe("warehouse_id");
    expect(inventoryWriteRateLimitEvents.userId.name).toBe("user_id");
    expect(inventoryWriteRateLimitEvents.attemptedAt.name).toBe("attempted_at");
  });

  it("uses full non-abbreviated SQL index names (<= 63 bytes) without _loc or _wh_", () => {
    const schemaSource = readFileSync(
      path.join(REPO_ROOT, "src/shared/db/schema/inventory.ts"),
      "utf8",
    );
    const ledgerUpSql = readFileSync(
      path.join(REPO_ROOT, "migrations/0023_create_stock_ledger_entries.up.sql"),
      "utf8",
    );
    const ledgerDownSql = readFileSync(
      path.join(REPO_ROOT, "migrations/0023_create_stock_ledger_entries.down.sql"),
      "utf8",
    );
    const rateLimitUpSql = readFileSync(
      path.join(REPO_ROOT, "migrations/0025_create_inventory_write_rate_limit_events.up.sql"),
      "utf8",
    );
    const rateLimitDownSql = readFileSync(
      path.join(REPO_ROOT, "migrations/0025_create_inventory_write_rate_limit_events.down.sql"),
      "utf8",
    );

    const expectedIndexNames = [
      "idx_stock_ledger_entries_warehouse_from_location",
      "idx_stock_ledger_entries_warehouse_to_location",
      "idx_inventory_write_rate_limit_events_warehouse_user_attempted",
    ];

    for (const indexName of expectedIndexNames) {
      expect(Buffer.byteLength(indexName, "utf8")).toBeLessThanOrEqual(63);
      expect(schemaSource).toContain(indexName);
    }
    expect(ledgerUpSql).toContain("idx_stock_ledger_entries_warehouse_from_location");
    expect(ledgerUpSql).toContain("idx_stock_ledger_entries_warehouse_to_location");
    expect(ledgerDownSql).toContain("idx_stock_ledger_entries_warehouse_from_location");
    expect(ledgerDownSql).toContain("idx_stock_ledger_entries_warehouse_to_location");
    expect(rateLimitUpSql).toContain(
      "idx_inventory_write_rate_limit_events_warehouse_user_attempted",
    );
    expect(rateLimitDownSql).toContain(
      "idx_inventory_write_rate_limit_events_warehouse_user_attempted",
    );

    for (const text of [
      schemaSource,
      ledgerUpSql,
      ledgerDownSql,
      rateLimitUpSql,
      rateLimitDownSql,
    ]) {
      expect(text).not.toMatch(/(_from_loc\b|_to_loc\b|_wh_)/);
    }
  });

  it("uses full non-abbreviated chk_stock_quants_cart_user_no_allocated_expected CHECK constraint", () => {
    const schemaSource = readFileSync(
      path.join(REPO_ROOT, "src/shared/db/schema/inventory.ts"),
      "utf8",
    );
    const quantsUpSql = readFileSync(
      path.join(REPO_ROOT, "migrations/0022_create_stock_quants.up.sql"),
      "utf8",
    );
    const stagedQuantsUpSql = readFileSync(
      path.join(
        REPO_ROOT,
        "docs/features/inventory-ledger/migrations/02_create_stock_quants.up.sql",
      ),
      "utf8",
    );

    const expectedConstraint = "chk_stock_quants_cart_user_no_allocated_expected";
    expect(Buffer.byteLength(expectedConstraint, "utf8")).toBeLessThanOrEqual(63);
    for (const text of [schemaSource, quantsUpSql, stagedQuantsUpSql]) {
      expect(text).toContain(expectedConstraint);
      expect(text).not.toContain("_no_alloc_");
    }
  });
});
