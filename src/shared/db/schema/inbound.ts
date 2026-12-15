import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { batches, partners, skuPackaging, skus } from "./catalog";
import { bins } from "./topology";
import { warehouses } from "./warehouses";

export const asns = pgTable(
  "asns",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    asnNumber: varchar("asn_number", { length: 40 }).notNull(),
    partnerId: uuid("partner_id").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("draft"),
    expectedArrivalDate: date("expected_arrival_date"),
    notes: text("notes"),
    discrepancyReasonCode: varchar("discrepancy_reason_code", { length: 32 }),
    discrepancyReasonExplanation: text("discrepancy_reason_explanation"),
    closureReasonCode: varchar("closure_reason_code", { length: 32 }),
    closureReasonExplanation: text("closure_reason_explanation"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    releasedByUserId: uuid("released_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    receivingStartedAt: timestamp("receiving_started_at", { withTimezone: true }),
    receivingFinishedAt: timestamp("receiving_finished_at", { withTimezone: true }),
    closedByUserId: uuid("closed_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_asns_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_asns_warehouse_asn_number").on(table.warehouseId, table.asnNumber),
    foreignKey({
      name: "fk_asns_warehouse_partner",
      columns: [table.warehouseId, table.partnerId],
      foreignColumns: [partners.warehouseId, partners.id],
    }).onDelete("restrict"),
    index("idx_asns_warehouse_status_created").on(
      table.warehouseId,
      table.status,
      table.createdAt,
      table.id,
    ),
    index("idx_asns_warehouse_partner").on(table.warehouseId, table.partnerId),
    index("idx_asns_created_by").on(table.createdByUserId),
    index("idx_asns_released_by")
      .on(table.releasedByUserId)
      .where(sql`${table.releasedByUserId} IS NOT NULL`),
    index("idx_asns_closed_by")
      .on(table.closedByUserId)
      .where(sql`${table.closedByUserId} IS NOT NULL`),
    index("idx_asns_cancelled_by")
      .on(table.cancelledByUserId)
      .where(sql`${table.cancelledByUserId} IS NOT NULL`),
    check("chk_asns_asn_number_format", sql`${table.asnNumber} ~ '^[A-Z0-9_-]{1,40}$'`),
    check(
      "chk_asns_status",
      sql`${table.status} IN ('draft', 'expected', 'in_receiving', 'received', 'discrepancy', 'closed', 'cancelled')`,
    ),
    check(
      "chk_asns_notes_length",
      sql`${table.notes} IS NULL OR char_length(${table.notes}) <= 1000`,
    ),
    check(
      "chk_asns_discrepancy_reason_code",
      sql`${table.discrepancyReasonCode} IS NULL OR ${table.discrepancyReasonCode} IN ('supplier_shortage', 'supplier_surplus', 'damaged_in_transit', 'quality_hold', 'other')`,
    ),
    check(
      "chk_asns_discrepancy_other_explanation",
      sql`${table.discrepancyReasonCode} <> 'other' OR (${table.discrepancyReasonExplanation} IS NOT NULL AND char_length(btrim(${table.discrepancyReasonExplanation})) >= 1)`,
    ),
    check(
      "chk_asns_closure_reason_code",
      sql`${table.closureReasonCode} IS NULL OR ${table.closureReasonCode} IN ('approved_shortage', 'approved_surplus', 'approved_quarantine_variance', 'supplier_claim_opened', 'other')`,
    ),
    check(
      "chk_asns_closure_other_explanation",
      sql`${table.closureReasonCode} <> 'other' OR (${table.closureReasonExplanation} IS NOT NULL AND char_length(btrim(${table.closureReasonExplanation})) >= 1)`,
    ),
  ],
);

export const asnLines = pgTable(
  "asn_lines",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    asnId: uuid("asn_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    skuPackagingId: uuid("sku_packaging_id"),
    expectedQuantity: integer("expected_quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_asn_lines_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_asn_lines_warehouse_asn_sku").on(table.warehouseId, table.asnId, table.skuId),
    foreignKey({
      name: "fk_asn_lines_warehouse_asn",
      columns: [table.warehouseId, table.asnId],
      foreignColumns: [asns.warehouseId, asns.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_asn_lines_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_asn_lines_warehouse_sku_packaging",
      columns: [table.warehouseId, table.skuPackagingId],
      foreignColumns: [skuPackaging.warehouseId, skuPackaging.id],
    }).onDelete("restrict"),
    index("idx_asn_lines_warehouse_asn").on(table.warehouseId, table.asnId),
    index("idx_asn_lines_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_asn_lines_warehouse_sku_packaging")
      .on(table.warehouseId, table.skuPackagingId)
      .where(sql`${table.skuPackagingId} IS NOT NULL`),
    check("chk_asn_lines_expected_quantity_positive", sql`${table.expectedQuantity} > 0`),
  ],
);

export const inboundReceiptBatches = pgTable(
  "inbound_receipt_batches",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    asnId: uuid("asn_id").notNull(),
    asnLineId: uuid("asn_line_id").notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    skuId: uuid("sku_id").notNull(),
    skuPackagingId: uuid("sku_packaging_id"),
    batchId: uuid("batch_id"),
    qualityStatus: varchar("quality_status", { length: 16 }).notNull(),
    autoQuarantinedReason: varchar("auto_quarantined_reason", { length: 32 }),
    targetBinId: uuid("target_bin_id").notNull(),
    quantity: integer("quantity").notNull(),
    reasonCode: varchar("reason_code", { length: 32 }),
    reasonExplanation: text("reason_explanation"),
    receivedByUserId: uuid("received_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_inbound_receipt_batches_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_inbound_receipt_batches_warehouse_idempotency_key").on(
      table.warehouseId,
      table.idempotencyKey,
    ),
    foreignKey({
      name: "fk_inbound_receipt_batches_warehouse_asn",
      columns: [table.warehouseId, table.asnId],
      foreignColumns: [asns.warehouseId, asns.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_inbound_receipt_batches_warehouse_asn_line",
      columns: [table.warehouseId, table.asnLineId],
      foreignColumns: [asnLines.warehouseId, asnLines.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_inbound_receipt_batches_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_inbound_receipt_batches_warehouse_sku_packaging",
      columns: [table.warehouseId, table.skuPackagingId],
      foreignColumns: [skuPackaging.warehouseId, skuPackaging.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_inbound_receipt_batches_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_inbound_receipt_batches_warehouse_target_bin",
      columns: [table.warehouseId, table.targetBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    index("idx_inbound_receipt_batches_warehouse_asn_created").on(
      table.warehouseId,
      table.asnId,
      table.createdAt,
      table.id,
    ),
    index("idx_inbound_receipt_batches_warehouse_asn_line").on(table.warehouseId, table.asnLineId),
    index("idx_inbound_receipt_batches_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_inbound_receipt_batches_warehouse_sku_packaging")
      .on(table.warehouseId, table.skuPackagingId)
      .where(sql`${table.skuPackagingId} IS NOT NULL`),
    index("idx_inbound_receipt_batches_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    index("idx_inbound_receipt_batches_warehouse_target_bin").on(
      table.warehouseId,
      table.targetBinId,
    ),
    index("idx_inbound_receipt_batches_received_by").on(table.receivedByUserId),
    check(
      "chk_inbound_receipt_batches_quality_status",
      sql`${table.qualityStatus} IN ('good', 'defect', 'quarantine')`,
    ),
    check(
      "chk_inbound_receipt_batches_auto_quarantined_reason",
      sql`${table.autoQuarantinedReason} IS NULL OR (${table.qualityStatus} = 'quarantine' AND ${table.autoQuarantinedReason} IN ('expired_batch', 'batch_hold'))`,
    ),
    check("chk_inbound_receipt_batches_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "chk_inbound_receipt_batches_reason_code",
      sql`${table.reasonCode} IS NULL OR ${table.reasonCode} IN ('damaged_in_transit', 'expired_on_arrival', 'batch_hold_on_arrival', 'quality_defect', 'packaging_damaged', 'other')`,
    ),
    check(
      "chk_inbound_receipt_batches_exception_reason_required",
      sql`${table.qualityStatus} = 'good' OR ${table.reasonCode} IS NOT NULL`,
    ),
    check(
      "chk_inbound_receipt_batches_other_explanation_required",
      sql`${table.reasonCode} <> 'other' OR (${table.reasonExplanation} IS NOT NULL AND char_length(btrim(${table.reasonExplanation})) >= 1)`,
    ),
  ],
);

export const quarantineDispositions = pgTable(
  "quarantine_dispositions",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    quarantineBinId: uuid("quarantine_bin_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    sourceQualityStatus: varchar("source_quality_status", { length: 16 }).notNull(),
    action: varchar("action", { length: 32 }).notNull(),
    quantity: integer("quantity").notNull(),
    reasonCode: varchar("reason_code", { length: 32 }).notNull(),
    reasonExplanation: text("reason_explanation"),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_quarantine_dispositions_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_quarantine_dispositions_warehouse_bin",
      columns: [table.warehouseId, table.quarantineBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_quarantine_dispositions_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_quarantine_dispositions_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    index("idx_quarantine_dispositions_warehouse_created").on(
      table.warehouseId,
      table.createdAt,
      table.id,
    ),
    index("idx_quarantine_dispositions_warehouse_bin").on(table.warehouseId, table.quarantineBinId),
    index("idx_quarantine_dispositions_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_quarantine_dispositions_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    index("idx_quarantine_dispositions_actor_user").on(table.actorUserId),
    check(
      "chk_quarantine_dispositions_source_quality_status",
      sql`${table.sourceQualityStatus} IN ('defect', 'quarantine')`,
    ),
    check(
      "chk_quarantine_dispositions_action",
      sql`${table.action} IN ('release_to_good', 'write_off_scrap', 'return_to_supplier')`,
    ),
    check("chk_quarantine_dispositions_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "chk_quarantine_dispositions_reason_code",
      sql`${table.reasonCode} IN ('qa_passed', 'repackaged_ok', 'damaged_beyond_repair', 'expired_stock', 'supplier_rma_approved', 'other')`,
    ),
    check(
      "chk_quarantine_dispositions_other_explanation_required",
      sql`${table.reasonCode} <> 'other' OR (${table.reasonExplanation} IS NOT NULL AND char_length(btrim(${table.reasonExplanation})) >= 1)`,
    ),
  ],
);

export type AsnRecord = typeof asns.$inferSelect;
export type NewAsnRecord = typeof asns.$inferInsert;
export type AsnLineRecord = typeof asnLines.$inferSelect;
export type NewAsnLineRecord = typeof asnLines.$inferInsert;
export type InboundReceiptBatchRecord = typeof inboundReceiptBatches.$inferSelect;
export type NewInboundReceiptBatchRecord = typeof inboundReceiptBatches.$inferInsert;
export type QuarantineDispositionRecord = typeof quarantineDispositions.$inferSelect;
export type NewQuarantineDispositionRecord = typeof quarantineDispositions.$inferInsert;
