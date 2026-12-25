import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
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
import { warehouses } from "./warehouses";

export const zones = pgTable(
  "zones",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    code: varchar("code", { length: 8 }).notNull(),
    displayName: varchar("display_name", { length: 80 }).notNull(),
    zoneType: varchar("zone_type", { length: 16 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_zones_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_zones_warehouse_code").on(table.warehouseId, table.code),
    check("chk_zones_code_format", sql`${table.code} ~ '^[A-Z0-9]{2,8}$'`),
    check(
      "chk_zones_display_name_trimmed_length",
      sql`char_length(btrim(${table.displayName})) BETWEEN 1 AND 80`,
    ),
    check(
      "chk_zones_zone_type",
      sql`${table.zoneType} IN ('receiving', 'storage', 'quarantine', 'packing', 'expedition')`,
    ),
  ],
);

export const bins = pgTable(
  "bins",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id").notNull(),
    aisle: varchar("aisle", { length: 4 }).notNull(),
    rack: varchar("rack", { length: 4 }).notNull(),
    tier: smallint("tier").notNull(),
    slot: varchar("slot", { length: 4 }).notNull(),
    canonicalAddress: varchar("canonical_address", { length: 32 }).notNull(),
    tierLevel: smallint("tier_level").notNull(),
    storageMode: varchar("storage_mode", { length: 16 }).notNull().default("dynamic"),
    pickSequence: integer("pick_sequence"),
    maxWeightKg: numeric("max_weight_kg", { precision: 10, scale: 2 }),
    maxLengthCm: numeric("max_length_cm", { precision: 8, scale: 2 }),
    maxWidthCm: numeric("max_width_cm", { precision: 8, scale: 2 }),
    maxHeightCm: numeric("max_height_cm", { precision: 8, scale: 2 }),
    isActive: boolean("is_active").notNull().default(true),
    isFrozen: boolean("is_frozen").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_bins_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_bins_warehouse_canonical_address").on(table.warehouseId, table.canonicalAddress),
    foreignKey({
      name: "fk_bins_warehouse_zone",
      columns: [table.warehouseId, table.zoneId],
      foreignColumns: [zones.warehouseId, zones.id],
    }).onDelete("cascade"),
    index("idx_bins_warehouse_zone_id").on(table.warehouseId, table.zoneId),
    index("idx_bins_warehouse_active_frozen").on(table.warehouseId, table.isActive, table.isFrozen),
    index("idx_bins_warehouse_pick_sequence_address").on(
      table.warehouseId,
      table.pickSequence,
      table.canonicalAddress,
    ),
    check("chk_bins_aisle_format", sql`${table.aisle} ~ '^[A-Z0-9]{1,4}$'`),
    check("chk_bins_rack_format", sql`${table.rack} ~ '^[A-Z0-9]{1,4}$'`),
    check("chk_bins_tier_range", sql`${table.tier} BETWEEN 1 AND 99`),
    check("chk_bins_slot_format", sql`${table.slot} ~ '^[A-Z0-9]{1,4}$'`),
    check(
      "chk_bins_canonical_address_format",
      sql`${table.canonicalAddress} ~ '^[A-Z0-9]{2,8}-[A-Z0-9]{1,4}-[A-Z0-9]{1,4}-[1-9][0-9]?-[A-Z0-9]{1,4}$'`,
    ),
    check(
      "chk_bins_tier_level_matches_tier",
      sql`${table.tierLevel} BETWEEN 1 AND 99 AND ${table.tierLevel} = ${table.tier}`,
    ),
    check("chk_bins_storage_mode", sql`${table.storageMode} IN ('static', 'dynamic')`),
    check(
      "chk_bins_pick_sequence_positive",
      sql`${table.pickSequence} IS NULL OR ${table.pickSequence} >= 1`,
    ),
    check(
      "chk_bins_max_weight_kg_positive",
      sql`${table.maxWeightKg} IS NULL OR ${table.maxWeightKg} > 0`,
    ),
    check(
      "chk_bins_max_length_cm_positive",
      sql`${table.maxLengthCm} IS NULL OR ${table.maxLengthCm} > 0`,
    ),
    check(
      "chk_bins_max_width_cm_positive",
      sql`${table.maxWidthCm} IS NULL OR ${table.maxWidthCm} > 0`,
    ),
    check(
      "chk_bins_max_height_cm_positive",
      sql`${table.maxHeightCm} IS NULL OR ${table.maxHeightCm} > 0`,
    ),
    check("chk_bins_inactive_not_frozen", sql`${table.isActive} OR NOT ${table.isFrozen}`),
  ],
);

export const binFreezeEvents = pgTable(
  "bin_freeze_events",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    binId: uuid("bin_id").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 16 }).notNull(),
    reasonCode: varchar("reason_code", { length: 48 }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_bin_freeze_events_warehouse_bin",
      columns: [table.warehouseId, table.binId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("cascade"),
    index("idx_bin_freeze_events_warehouse_bin_created").on(
      table.warehouseId,
      table.binId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("idx_bin_freeze_events_actor_user_id")
      .on(table.actorUserId)
      .where(sql`${table.actorUserId} IS NOT NULL`),
    check("chk_bin_freeze_events_action", sql`${table.action} IN ('freeze', 'unblock')`),
    check(
      "chk_bin_freeze_events_action_reason",
      sql`(${table.action} = 'freeze' AND ${table.reasonCode} IN ('damaged_rack_safety_hazard', 'quality_contamination_hold', 'inventory_discrepancy_cycle_count', 'blocked_access_maintenance', 'short_pick_discrepancy', 'other')) OR (${table.action} = 'unblock' AND ${table.reasonCode} IN ('issue_resolved_repaired', 'count_audit_verified', 'freeze_placed_in_error', 'cycle_count_cancelled', 'other'))`,
    ),
    check(
      "chk_bin_freeze_events_note_length",
      sql`${table.note} IS NULL OR char_length(btrim(${table.note})) <= 500`,
    ),
    check(
      "chk_bin_freeze_events_other_note_required",
      sql`${table.reasonCode} <> 'other' OR (${table.note} IS NOT NULL AND char_length(btrim(${table.note})) BETWEEN 1 AND 500)`,
    ),
  ],
);

export const binFreezeHolds = pgTable(
  "bin_freeze_holds",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    binId: uuid("bin_id").notNull(),
    holdOrigin: varchar("hold_origin", { length: 16 }).notNull(),
    reasonCode: varchar("reason_code", { length: 48 }).notNull(),
    note: text("note"),
    isActive: boolean("is_active").notNull().default(true),
    placedByUserId: uuid("placed_by_user_id").references(() => users.id, { onDelete: "set null" }),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    releasedByUserId: uuid("released_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releaseReasonCode: varchar("release_reason_code", { length: 48 }),
    releaseNote: text("release_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_bin_freeze_holds_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_bin_freeze_holds_warehouse_bin",
      columns: [table.warehouseId, table.binId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("cascade"),
    uniqueIndex("uq_bin_freeze_holds_active_manual_per_bin")
      .on(table.warehouseId, table.binId)
      .where(sql`${table.holdOrigin} = 'manual' AND ${table.isActive} = TRUE`),
    index("idx_bin_freeze_holds_warehouse_bin_active").on(
      table.warehouseId,
      table.binId,
      table.isActive,
      table.holdOrigin,
    ),
    index("idx_bin_freeze_holds_placed_by")
      .on(table.placedByUserId)
      .where(sql`${table.placedByUserId} IS NOT NULL`),
    index("idx_bin_freeze_holds_released_by")
      .on(table.releasedByUserId)
      .where(sql`${table.releasedByUserId} IS NOT NULL`),
    check(
      "chk_bin_freeze_holds_origin",
      sql`${table.holdOrigin} IN ('manual', 'short_pick', 'cycle_count')`,
    ),
    check(
      "chk_bin_freeze_holds_reason_code",
      sql`${table.reasonCode} IN ('damaged_rack_safety_hazard', 'quality_contamination_hold', 'inventory_discrepancy_cycle_count', 'blocked_access_maintenance', 'short_pick_discrepancy', 'other')`,
    ),
    check(
      "chk_bin_freeze_holds_note_length",
      sql`${table.note} IS NULL OR char_length(btrim(${table.note})) <= 500`,
    ),
    check(
      "chk_bin_freeze_holds_other_note_required",
      sql`${table.reasonCode} <> 'other' OR (${table.note} IS NOT NULL AND char_length(btrim(${table.note})) BETWEEN 1 AND 500)`,
    ),
    check(
      "chk_bin_freeze_holds_release_reason_code",
      sql`${table.releaseReasonCode} IS NULL OR ${table.releaseReasonCode} IN ('issue_resolved_repaired', 'count_audit_verified', 'freeze_placed_in_error', 'cycle_count_cancelled', 'other')`,
    ),
    check(
      "chk_bin_freeze_holds_release_note_length",
      sql`${table.releaseNote} IS NULL OR char_length(btrim(${table.releaseNote})) <= 500`,
    ),
    check(
      "chk_bin_freeze_holds_release_other_note_required",
      sql`${table.releaseReasonCode} IS NULL OR ${table.releaseReasonCode} <> 'other' OR (${table.releaseNote} IS NOT NULL AND char_length(btrim(${table.releaseNote})) BETWEEN 1 AND 500)`,
    ),
    check(
      "chk_bin_freeze_holds_active_state",
      sql`(${table.isActive} = TRUE AND ${table.releasedByUserId} IS NULL AND ${table.releasedAt} IS NULL AND ${table.releaseReasonCode} IS NULL AND ${table.releaseNote} IS NULL) OR (${table.isActive} = FALSE AND ${table.releasedAt} IS NOT NULL AND ${table.releaseReasonCode} IS NOT NULL)`,
    ),
  ],
);

export const topologyBulkRateLimitEvents = pgTable(
  "topology_bulk_rate_limit_events",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_topology_bulk_rate_limit_events_user_attempted").on(
      table.userId,
      table.attemptedAt.desc(),
    ),
  ],
);

export type ZoneRecord = typeof zones.$inferSelect;
export type NewZoneRecord = typeof zones.$inferInsert;
export type BinRecord = typeof bins.$inferSelect;
export type NewBinRecord = typeof bins.$inferInsert;
export type BinFreezeEventRecord = typeof binFreezeEvents.$inferSelect;
export type NewBinFreezeEventRecord = typeof binFreezeEvents.$inferInsert;
export type BinFreezeHoldRecord = typeof binFreezeHolds.$inferSelect;
export type NewBinFreezeHoldRecord = typeof binFreezeHolds.$inferInsert;
export type TopologyBulkRateLimitEventRecord = typeof topologyBulkRateLimitEvents.$inferSelect;
export type NewTopologyBulkRateLimitEventRecord = typeof topologyBulkRateLimitEvents.$inferInsert;
