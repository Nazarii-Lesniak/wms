import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { batches, skuCategories, skus } from "./catalog";
import { bins, zones } from "./topology";
import { warehouses } from "./warehouses";

export const putawayRules = pgTable(
  "putaway_rules",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    ruleKind: varchar("rule_kind", { length: 16 }).notNull(),
    staticBinId: uuid("static_bin_id"),
    skuId: uuid("sku_id"),
    skuCategoryId: uuid("sku_category_id"),
    targetZoneId: uuid("target_zone_id"),
    minTierLevel: smallint("min_tier_level"),
    maxTierLevel: smallint("max_tier_level"),
    allowMixedSku: boolean("allow_mixed_sku").notNull().default(true),
    allowMixedBatch: boolean("allow_mixed_batch").notNull().default(true),
    priorityRank: integer("priority_rank").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_putaway_rules_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_putaway_rules_warehouse_static_bin",
      columns: [table.warehouseId, table.staticBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_putaway_rules_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_putaway_rules_warehouse_sku_category",
      columns: [table.warehouseId, table.skuCategoryId],
      foreignColumns: [skuCategories.warehouseId, skuCategories.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_putaway_rules_warehouse_target_zone",
      columns: [table.warehouseId, table.targetZoneId],
      foreignColumns: [zones.warehouseId, zones.id],
    }).onDelete("restrict"),
    uniqueIndex("uq_putaway_rules_active_static_bin")
      .on(table.warehouseId, table.staticBinId)
      .where(sql`${table.ruleKind} = 'static_bin' AND ${table.isActive} = TRUE`),
    index("idx_putaway_rules_warehouse_static_lookup")
      .on(table.warehouseId, table.skuId, table.isActive, table.priorityRank)
      .where(sql`${table.ruleKind} = 'static_bin'`),
    index("idx_putaway_rules_warehouse_dynamic_lookup")
      .on(table.warehouseId, table.isActive, table.priorityRank, table.createdAt)
      .where(sql`${table.ruleKind} = 'dynamic'`),
    index("idx_putaway_rules_warehouse_sku_category")
      .on(table.warehouseId, table.skuCategoryId)
      .where(sql`${table.skuCategoryId} IS NOT NULL`),
    index("idx_putaway_rules_warehouse_target_zone")
      .on(table.warehouseId, table.targetZoneId)
      .where(sql`${table.targetZoneId} IS NOT NULL`),
    index("idx_putaway_rules_warehouse_static_bin")
      .on(table.warehouseId, table.staticBinId)
      .where(sql`${table.staticBinId} IS NOT NULL`),
    check("chk_putaway_rules_rule_kind", sql`${table.ruleKind} IN ('static_bin', 'dynamic')`),
    check("chk_putaway_rules_priority_positive", sql`${table.priorityRank} > 0`),
    check(
      "chk_putaway_rules_min_tier_range",
      sql`${table.minTierLevel} IS NULL OR ${table.minTierLevel} BETWEEN 1 AND 99`,
    ),
    check(
      "chk_putaway_rules_max_tier_range",
      sql`${table.maxTierLevel} IS NULL OR ${table.maxTierLevel} BETWEEN 1 AND 99`,
    ),
    check(
      "chk_putaway_rules_tier_bounds",
      sql`${table.minTierLevel} IS NULL OR ${table.maxTierLevel} IS NULL OR ${table.minTierLevel} <= ${table.maxTierLevel}`,
    ),
    check(
      "chk_putaway_rules_static_bin_shape",
      sql`${table.ruleKind} <> 'static_bin' OR (${table.staticBinId} IS NOT NULL AND ${table.skuId} IS NOT NULL AND ${table.skuCategoryId} IS NULL AND ${table.targetZoneId} IS NULL AND ${table.minTierLevel} IS NULL AND ${table.maxTierLevel} IS NULL)`,
    ),
    check(
      "chk_putaway_rules_dynamic_shape",
      sql`${table.ruleKind} <> 'dynamic' OR (${table.staticBinId} IS NULL AND (${table.skuId} IS NOT NULL OR ${table.skuCategoryId} IS NOT NULL) AND (${table.targetZoneId} IS NOT NULL OR ${table.minTierLevel} IS NOT NULL OR ${table.maxTierLevel} IS NOT NULL OR ${table.allowMixedSku} = FALSE OR ${table.allowMixedBatch} = FALSE))`,
    ),
  ],
);

export const stockQuants = pgTable(
  "stock_quants",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    locationType: varchar("location_type", { length: 24 }).notNull(),
    locationId: uuid("location_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    qualityStatus: varchar("quality_status", { length: 16 }).notNull(),
    quantityOnHand: integer("quantity_on_hand").notNull().default(0),
    quantityAllocated: integer("quantity_allocated").notNull().default(0),
    quantityExpected: integer("quantity_expected").notNull().default(0),
    earliestReceiptAt: timestamp("earliest_receipt_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_stock_quants_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_stock_quants_natural_key")
      .on(
        table.warehouseId,
        table.locationType,
        table.locationId,
        table.skuId,
        table.batchId,
        table.qualityStatus,
      )
      .nullsNotDistinct(),
    foreignKey({
      name: "fk_stock_quants_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_stock_quants_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    index("idx_stock_quants_warehouse_sku_fefo")
      .on(table.warehouseId, table.skuId, table.qualityStatus, table.locationType)
      .where(sql`${table.quantityOnHand} > ${table.quantityAllocated}`),
    index("idx_stock_quants_warehouse_location").on(
      table.warehouseId,
      table.locationType,
      table.locationId,
    ),
    index("idx_stock_quants_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    check("chk_stock_quants_location_type", sql`${table.locationType} IN ('bin', 'cart_user')`),
    check(
      "chk_stock_quants_quality_status",
      sql`${table.qualityStatus} IN ('good', 'defect', 'quarantine')`,
    ),
    check("chk_stock_quants_quantity_on_hand_non_negative", sql`${table.quantityOnHand} >= 0`),
    check("chk_stock_quants_quantity_allocated_non_negative", sql`${table.quantityAllocated} >= 0`),
    check("chk_stock_quants_quantity_expected_non_negative", sql`${table.quantityExpected} >= 0`),
    check(
      "chk_stock_quants_allocated_within_on_hand",
      sql`${table.quantityAllocated} <= ${table.quantityOnHand}`,
    ),
    check(
      "chk_stock_quants_cart_user_no_allocated_expected",
      sql`${table.locationType} <> 'cart_user' OR (${table.quantityAllocated} = 0 AND ${table.quantityExpected} = 0)`,
    ),
    check(
      "chk_stock_quants_earliest_receipt_lineage",
      sql`(${table.quantityOnHand} = 0 AND ${table.earliestReceiptAt} IS NULL) OR (${table.quantityOnHand} > 0 AND ${table.earliestReceiptAt} IS NOT NULL)`,
    ),
  ],
);

export const stockLedgerEntries = pgTable(
  "stock_ledger_entries",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    qualityStatus: varchar("quality_status", { length: 16 }).notNull(),
    sourceQualityStatus: varchar("source_quality_status", { length: 16 }),
    quantity: integer("quantity").notNull(),
    fromLocationType: varchar("from_location_type", { length: 24 }).notNull(),
    fromLocationId: uuid("from_location_id"),
    toLocationType: varchar("to_location_type", { length: 24 }).notNull(),
    toLocationId: uuid("to_location_id"),
    movementKind: varchar("movement_kind", { length: 32 }).notNull(),
    reasonCode: varchar("reason_code", { length: 32 }),
    reasonExplanation: text("reason_explanation"),
    putawayRuleId: uuid("putaway_rule_id"),
    operationReference: varchar("operation_reference", { length: 120 }),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_ledger_entries_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_stock_ledger_entries_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_stock_ledger_entries_warehouse_putaway_rule",
      columns: [table.warehouseId, table.putawayRuleId],
      foreignColumns: [putawayRules.warehouseId, putawayRules.id],
    }).onDelete("restrict"),
    index("idx_stock_ledger_entries_warehouse_created_id").on(
      table.warehouseId,
      table.createdAt,
      table.id,
    ),
    index("idx_stock_ledger_entries_warehouse_sku_created").on(
      table.warehouseId,
      table.skuId,
      table.createdAt,
      table.id,
    ),
    index("idx_stock_ledger_entries_warehouse_from_location")
      .on(table.warehouseId, table.fromLocationType, table.fromLocationId, table.createdAt)
      .where(sql`${table.fromLocationId} IS NOT NULL`),
    index("idx_stock_ledger_entries_warehouse_to_location")
      .on(table.warehouseId, table.toLocationType, table.toLocationId, table.createdAt)
      .where(sql`${table.toLocationId} IS NOT NULL`),
    index("idx_stock_ledger_entries_warehouse_putaway_rule")
      .on(table.warehouseId, table.putawayRuleId)
      .where(sql`${table.putawayRuleId} IS NOT NULL`),
    index("idx_stock_ledger_entries_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    index("idx_stock_ledger_entries_actor_user").on(table.actorUserId),
    check(
      "chk_stock_ledger_entries_quality_status",
      sql`${table.qualityStatus} IN ('good', 'defect', 'quarantine')`,
    ),
    check("chk_stock_ledger_entries_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "chk_stock_ledger_entries_from_location_type",
      sql`${table.fromLocationType} IN ('bin', 'cart_user', 'external_supplier', 'shipped', 'lost_and_found')`,
    ),
    check(
      "chk_stock_ledger_entries_to_location_type",
      sql`${table.toLocationType} IN ('bin', 'cart_user', 'external_supplier', 'shipped', 'lost_and_found')`,
    ),
    check(
      "chk_stock_ledger_entries_from_location_id",
      sql`(${table.fromLocationType} IN ('bin', 'cart_user') AND ${table.fromLocationId} IS NOT NULL) OR (${table.fromLocationType} NOT IN ('bin', 'cart_user') AND ${table.fromLocationId} IS NULL)`,
    ),
    check(
      "chk_stock_ledger_entries_to_location_id",
      sql`(${table.toLocationType} IN ('bin', 'cart_user') AND ${table.toLocationId} IS NOT NULL) OR (${table.toLocationType} NOT IN ('bin', 'cart_user') AND ${table.toLocationId} IS NULL)`,
    ),
    check(
      "chk_stock_ledger_entries_distinct_endpoints",
      sql`(${table.movementKind} = 'quality_conversion' AND ${table.fromLocationType} = 'bin' AND ${table.toLocationType} = 'bin' AND ${table.fromLocationId} IS NOT NULL AND ${table.fromLocationId} = ${table.toLocationId}) OR (${table.movementKind} <> 'quality_conversion' AND NOT (${table.fromLocationType} = ${table.toLocationType} AND ${table.fromLocationId} IS NOT DISTINCT FROM ${table.toLocationId}))`,
    ),
    check(
      "chk_stock_ledger_entries_source_quality_status",
      sql`(${table.movementKind} = 'quality_conversion' AND ${table.sourceQualityStatus} IN ('defect', 'quarantine') AND ${table.qualityStatus} = 'good') OR (${table.movementKind} <> 'quality_conversion' AND ${table.sourceQualityStatus} IS NULL)`,
    ),
    check(
      "chk_stock_ledger_entries_movement_kind",
      sql`${table.movementKind} IN ('manual_move', 'adjustment', 'receipt', 'pick', 'putback', 'dispatch', 'quality_conversion')`,
    ),
    check(
      "chk_stock_ledger_entries_reason_code",
      sql`${table.reasonCode} IS NULL OR ${table.reasonCode} IN ('opening_balance', 'found_stock', 'damage_write_off', 'missing_write_off', 'cycle_count_variance', 'quarantine_release_to_good', 'quarantine_scrap', 'quarantine_return_to_supplier', 'putaway_reclaim', 'putaway_override', 'outbound_shortage_write_off', 'outbound_damaged_quarantine', 'outbound_hold_quarantine', 'outbound_pick_reclaim', 'outbound_cart_handoff', 'outbound_putback_override', 'other')`,
    ),
    check(
      "chk_stock_ledger_entries_adjustment_reason_required",
      sql`${table.movementKind} <> 'adjustment' OR ${table.reasonCode} IS NOT NULL`,
    ),
    check(
      "chk_stock_ledger_entries_other_explanation_required",
      sql`${table.reasonCode} <> 'other' OR (${table.reasonExplanation} IS NOT NULL AND char_length(btrim(${table.reasonExplanation})) >= 1)`,
    ),
  ],
);

export const expectedCommitments = pgTable(
  "expected_commitments",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    binId: uuid("bin_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    qualityStatus: varchar("quality_status", { length: 16 }).notNull(),
    quantity: integer("quantity").notNull(),
    putawayRuleId: uuid("putaway_rule_id"),
    sourceReference: varchar("source_reference", { length: 120 }).notNull(),
    status: varchar("status", { length: 16 }).notNull().default("active"),
    isUnplaced: boolean("is_unplaced").notNull().default(false),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_expected_commitments_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_expected_commitments_warehouse_bin",
      columns: [table.warehouseId, table.binId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_expected_commitments_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_expected_commitments_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_expected_commitments_warehouse_putaway_rule",
      columns: [table.warehouseId, table.putawayRuleId],
      foreignColumns: [putawayRules.warehouseId, putawayRules.id],
    }).onDelete("restrict"),
    index("idx_expected_commitments_warehouse_bin_active").on(
      table.warehouseId,
      table.binId,
      table.status,
    ),
    index("idx_expected_commitments_warehouse_sku_active").on(
      table.warehouseId,
      table.skuId,
      table.status,
    ),
    index("idx_expected_commitments_warehouse_putaway_rule")
      .on(table.warehouseId, table.putawayRuleId)
      .where(sql`${table.putawayRuleId} IS NOT NULL`),
    index("idx_expected_commitments_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    index("idx_expected_commitments_created_by").on(table.createdByUserId),
    check(
      "chk_expected_commitments_quality_status",
      sql`${table.qualityStatus} IN ('good', 'defect', 'quarantine')`,
    ),
    check("chk_expected_commitments_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "chk_expected_commitments_status",
      sql`${table.status} IN ('active', 'consumed', 'released')`,
    ),
    check(
      "chk_expected_commitments_unplaced_only_when_active",
      sql`${table.status} = 'active' OR ${table.isUnplaced} = FALSE`,
    ),
  ],
);

export const inventoryWriteRateLimitEvents = pgTable(
  "inventory_write_rate_limit_events",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_inventory_write_rate_limit_events_warehouse_user_attempted").on(
      table.warehouseId,
      table.userId,
      table.attemptedAt,
    ),
  ],
);
