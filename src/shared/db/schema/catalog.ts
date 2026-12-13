import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { warehouses } from "./warehouses";

export const skuCategories = pgTable(
  "sku_categories",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 80 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_sku_categories_warehouse_id_id").on(table.warehouseId, table.id),
    uniqueIndex("uq_sku_categories_warehouse_name_lower").on(
      table.warehouseId,
      sql`lower(${table.name})`,
    ),
    check(
      "chk_sku_categories_name_trimmed_length",
      sql`char_length(${table.name}) BETWEEN 1 AND 80 AND ${table.name} = btrim(${table.name})`,
    ),
  ],
);

export const skus = pgTable(
  "skus",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id"),
    skuCode: varchar("sku_code", { length: 40 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    baseUom: varchar("base_uom", { length: 16 }).notNull(),
    barcode: varchar("barcode", { length: 64 }),
    weightKg: numeric("weight_kg", { precision: 10, scale: 2 }),
    lengthCm: numeric("length_cm", { precision: 8, scale: 2 }),
    widthCm: numeric("width_cm", { precision: 8, scale: 2 }),
    heightCm: numeric("height_cm", { precision: 8, scale: 2 }),
    trackBatches: boolean("track_batches").notNull().default(false),
    requiresExpiry: boolean("requires_expiry").notNull().default(false),
    thumbnailKey: varchar("thumbnail_key", { length: 255 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_skus_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_skus_warehouse_sku_code").on(table.warehouseId, table.skuCode),
    foreignKey({
      name: "fk_skus_warehouse_category",
      columns: [table.warehouseId, table.categoryId],
      foreignColumns: [skuCategories.warehouseId, skuCategories.id],
    }).onDelete("cascade"),
    index("idx_skus_warehouse_active").on(table.warehouseId, table.isActive, table.skuCode),
    index("idx_skus_warehouse_category_id")
      .on(table.warehouseId, table.categoryId)
      .where(sql`${table.categoryId} IS NOT NULL`),
    check("chk_skus_sku_code_format", sql`${table.skuCode} ~ '^[A-Z0-9_-]{1,40}$'`),
    check("chk_skus_name_trimmed_length", sql`char_length(btrim(${table.name})) BETWEEN 1 AND 120`),
    check(
      "chk_skus_description_length",
      sql`${table.description} IS NULL OR char_length(btrim(${table.description})) <= 1000`,
    ),
    check(
      "chk_skus_base_uom",
      sql`${table.baseUom} IN ('piece', 'gram', 'kilogram', 'milliliter', 'liter', 'centimeter', 'meter', 'pair', 'set')`,
    ),
    check(
      "chk_skus_barcode_format",
      sql`${table.barcode} IS NULL OR (${table.barcode} ~ '^[!-~]{1,64}$' AND ${table.barcode} = upper(${table.barcode}))`,
    ),
    check("chk_skus_weight_kg_positive", sql`${table.weightKg} IS NULL OR ${table.weightKg} > 0`),
    check("chk_skus_length_cm_positive", sql`${table.lengthCm} IS NULL OR ${table.lengthCm} > 0`),
    check("chk_skus_width_cm_positive", sql`${table.widthCm} IS NULL OR ${table.widthCm} > 0`),
    check("chk_skus_height_cm_positive", sql`${table.heightCm} IS NULL OR ${table.heightCm} > 0`),
    check(
      "chk_skus_expiry_requires_batch_tracking",
      sql`NOT ${table.requiresExpiry} OR ${table.trackBatches}`,
    ),
    check(
      "chk_skus_thumbnail_key_length",
      sql`${table.thumbnailKey} IS NULL OR char_length(btrim(${table.thumbnailKey})) BETWEEN 1 AND 255`,
    ),
  ],
);

export const skuPackaging = pgTable(
  "sku_packaging",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    skuId: uuid("sku_id").notNull(),
    tierName: varchar("tier_name", { length: 80 }).notNull(),
    baseUomMultiplier: integer("base_uom_multiplier").notNull(),
    barcode: varchar("barcode", { length: 64 }),
    weightKg: numeric("weight_kg", { precision: 10, scale: 2 }),
    lengthCm: numeric("length_cm", { precision: 8, scale: 2 }),
    widthCm: numeric("width_cm", { precision: 8, scale: 2 }),
    heightCm: numeric("height_cm", { precision: 8, scale: 2 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_sku_packaging_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_sku_packaging_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("cascade"),
    uniqueIndex("uq_sku_packaging_sku_tier_name_lower").on(
      table.skuId,
      sql`lower(${table.tierName})`,
    ),
    index("idx_sku_packaging_warehouse_sku_id").on(table.warehouseId, table.skuId),
    check(
      "chk_sku_packaging_tier_name_trimmed_length",
      sql`char_length(${table.tierName}) BETWEEN 1 AND 80 AND ${table.tierName} = btrim(${table.tierName})`,
    ),
    check("chk_sku_packaging_multiplier_min", sql`${table.baseUomMultiplier} >= 2`),
    check(
      "chk_sku_packaging_barcode_format",
      sql`${table.barcode} IS NULL OR (${table.barcode} ~ '^[!-~]{1,64}$' AND ${table.barcode} = upper(${table.barcode}))`,
    ),
    check(
      "chk_sku_packaging_weight_kg_positive",
      sql`${table.weightKg} IS NULL OR ${table.weightKg} > 0`,
    ),
    check(
      "chk_sku_packaging_length_cm_positive",
      sql`${table.lengthCm} IS NULL OR ${table.lengthCm} > 0`,
    ),
    check(
      "chk_sku_packaging_width_cm_positive",
      sql`${table.widthCm} IS NULL OR ${table.widthCm} > 0`,
    ),
    check(
      "chk_sku_packaging_height_cm_positive",
      sql`${table.heightCm} IS NULL OR ${table.heightCm} > 0`,
    ),
  ],
);

export const catalogBarcodes = pgTable(
  "catalog_barcodes",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    normalizedBarcode: varchar("normalized_barcode", { length: 64 }).notNull(),
    skuId: uuid("sku_id"),
    skuPackagingId: uuid("sku_packaging_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_catalog_barcodes_warehouse_barcode").on(table.warehouseId, table.normalizedBarcode),
    foreignKey({
      name: "fk_catalog_barcodes_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_catalog_barcodes_warehouse_packaging",
      columns: [table.warehouseId, table.skuPackagingId],
      foreignColumns: [skuPackaging.warehouseId, skuPackaging.id],
    }).onDelete("cascade"),
    uniqueIndex("uq_catalog_barcodes_warehouse_sku_id")
      .on(table.warehouseId, table.skuId)
      .where(sql`${table.skuId} IS NOT NULL`),
    uniqueIndex("uq_catalog_barcodes_warehouse_packaging_id")
      .on(table.warehouseId, table.skuPackagingId)
      .where(sql`${table.skuPackagingId} IS NOT NULL`),
    check(
      "chk_catalog_barcodes_format",
      sql`${table.normalizedBarcode} ~ '^[!-~]{1,64}$' AND ${table.normalizedBarcode} = upper(${table.normalizedBarcode})`,
    ),
    check(
      "chk_catalog_barcodes_exactly_one_target",
      sql`(${table.skuId} IS NOT NULL AND ${table.skuPackagingId} IS NULL) OR (${table.skuId} IS NULL AND ${table.skuPackagingId} IS NOT NULL)`,
    ),
  ],
);

export const batches = pgTable(
  "batches",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    skuId: uuid("sku_id").notNull(),
    batchNumber: varchar("batch_number", { length: 64 }).notNull(),
    manufacturedDate: date("manufactured_date", { mode: "string" }),
    expiryDate: date("expiry_date", { mode: "string" }),
    isHeld: boolean("is_held").notNull().default(false),
    currentHoldReasonCode: varchar("current_hold_reason_code", { length: 48 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_batches_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_batches_warehouse_sku_batch_number").on(
      table.warehouseId,
      table.skuId,
      table.batchNumber,
    ),
    foreignKey({
      name: "fk_batches_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("cascade"),
    index("idx_batches_warehouse_expiry_date").on(
      table.warehouseId,
      sql`${table.expiryDate} ASC NULLS LAST`,
      table.id,
    ),
    index("idx_batches_warehouse_held_sku").on(table.warehouseId, table.isHeld, table.skuId),
    check("chk_batches_batch_number_format", sql`${table.batchNumber} ~ '^[A-Z0-9._/-]{1,64}$'`),
    check(
      "chk_batches_expiry_not_before_manufactured",
      sql`${table.manufacturedDate} IS NULL OR ${table.expiryDate} IS NULL OR ${table.expiryDate} >= ${table.manufacturedDate}`,
    ),
    check(
      "chk_batches_hold_state_consistency",
      sql`(NOT ${table.isHeld} AND ${table.currentHoldReasonCode} IS NULL) OR (${table.isHeld} AND ${table.currentHoldReasonCode} IN ('quality_contamination_hold', 'supplier_recall', 'damaged_compromised_lot', 'expired_near_expiry_hold', 'other'))`,
    ),
  ],
);

export const batchHoldEvents = pgTable(
  "batch_hold_events",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 16 }).notNull(),
    reasonCode: varchar("reason_code", { length: 48 }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_batch_hold_events_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("cascade"),
    index("idx_batch_hold_events_warehouse_batch_created").on(
      table.warehouseId,
      table.batchId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("idx_batch_hold_events_actor_user_id")
      .on(table.actorUserId)
      .where(sql`${table.actorUserId} IS NOT NULL`),
    check("chk_batch_hold_events_action", sql`${table.action} IN ('hold', 'release')`),
    check(
      "chk_batch_hold_events_action_reason",
      sql`(${table.action} = 'hold' AND ${table.reasonCode} IN ('quality_contamination_hold', 'supplier_recall', 'damaged_compromised_lot', 'expired_near_expiry_hold', 'other')) OR (${table.action} = 'release' AND ${table.reasonCode} IN ('issue_resolved_cleared', 'reinspection_passed', 'hold_placed_in_error', 'other'))`,
    ),
    check(
      "chk_batch_hold_events_note_length",
      sql`${table.note} IS NULL OR char_length(btrim(${table.note})) <= 500`,
    ),
    check(
      "chk_batch_hold_events_other_note_required",
      sql`${table.reasonCode} <> 'other' OR (${table.note} IS NOT NULL AND char_length(btrim(${table.note})) BETWEEN 1 AND 500)`,
    ),
  ],
);

export const partners = pgTable(
  "partners",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    partnerCode: varchar("partner_code", { length: 40 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    roleType: varchar("role_type", { length: 16 }).notNull(),
    contactName: varchar("contact_name", { length: 120 }),
    workEmail: varchar("work_email", { length: 255 }),
    businessPhone: varchar("business_phone", { length: 40 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_partners_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_partners_warehouse_partner_code").on(table.warehouseId, table.partnerCode),
    index("idx_partners_warehouse_role_active").on(
      table.warehouseId,
      table.roleType,
      table.isActive,
    ),
    check("chk_partners_partner_code_format", sql`${table.partnerCode} ~ '^[A-Z0-9_-]{1,40}$'`),
    check(
      "chk_partners_name_trimmed_length",
      sql`char_length(btrim(${table.name})) BETWEEN 1 AND 120`,
    ),
    check("chk_partners_role_type", sql`${table.roleType} IN ('supplier', 'customer', 'both')`),
    check(
      "chk_partners_contact_name_length",
      sql`${table.contactName} IS NULL OR char_length(btrim(${table.contactName})) <= 120`,
    ),
    check(
      "chk_partners_work_email_format",
      sql`${table.workEmail} IS NULL OR (char_length(btrim(${table.workEmail})) BETWEEN 3 AND 255 AND ${table.workEmail} ~ '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$')`,
    ),
    check(
      "chk_partners_business_phone_length",
      sql`${table.businessPhone} IS NULL OR char_length(btrim(${table.businessPhone})) <= 40`,
    ),
  ],
);

export const uploadRateLimitEvents = pgTable(
  "upload_rate_limit_events",
  {
    id: uuid("id").primaryKey(),
    accountHolderId: uuid("account_holder_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_upload_rate_limit_events_account_created").on(
      table.accountHolderId,
      table.createdAt.desc(),
    ),
  ],
);

export type SkuCategoryRecord = typeof skuCategories.$inferSelect;
export type NewSkuCategoryRecord = typeof skuCategories.$inferInsert;
export type SkuRecord = typeof skus.$inferSelect;
export type NewSkuRecord = typeof skus.$inferInsert;
export type SkuPackagingRecord = typeof skuPackaging.$inferSelect;
export type NewSkuPackagingRecord = typeof skuPackaging.$inferInsert;
export type CatalogBarcodeRecord = typeof catalogBarcodes.$inferSelect;
export type NewCatalogBarcodeRecord = typeof catalogBarcodes.$inferInsert;
export type BatchRecord = typeof batches.$inferSelect;
export type NewBatchRecord = typeof batches.$inferInsert;
export type BatchHoldEventRecord = typeof batchHoldEvents.$inferSelect;
export type NewBatchHoldEventRecord = typeof batchHoldEvents.$inferInsert;
export type PartnerRecord = typeof partners.$inferSelect;
export type NewPartnerRecord = typeof partners.$inferInsert;
export type UploadRateLimitEventRecord = typeof uploadRateLimitEvents.$inferSelect;
export type NewUploadRateLimitEventRecord = typeof uploadRateLimitEvents.$inferInsert;
