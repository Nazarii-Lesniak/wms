import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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

export const outboundOrders = pgTable(
  "outbound_orders",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    orderNumber: varchar("order_number", { length: 40 }).notNull(),
    partnerId: uuid("partner_id").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("new"),
    isVip: boolean("is_vip").notNull().default(false),
    isShortShipped: boolean("is_short_shipped").notNull().default(false),
    notes: text("notes"),
    holdKind: varchar("hold_kind", { length: 32 }),
    holdReasonCode: varchar("hold_reason_code", { length: 32 }),
    holdReasonExplanation: text("hold_reason_explanation"),
    holdSetByUserId: uuid("hold_set_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    holdSetAt: timestamp("hold_set_at", { withTimezone: true }),
    holdResolutionAction: varchar("hold_resolution_action", { length: 32 }),
    holdResolutionReasonCode: varchar("hold_resolution_reason_code", { length: 32 }),
    holdResolutionExplanation: text("hold_resolution_explanation"),
    holdResolvedByUserId: uuid("hold_resolved_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    holdResolvedAt: timestamp("hold_resolved_at", { withTimezone: true }),
    shortShipReasonCode: varchar("short_ship_reason_code", { length: 32 }),
    shortShipReasonExplanation: text("short_ship_reason_explanation"),
    cancelReasonCode: varchar("cancel_reason_code", { length: 32 }),
    cancelReasonExplanation: text("cancel_reason_explanation"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    allocatedByUserId: uuid("allocated_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    allocatedAt: timestamp("allocated_at", { withTimezone: true }),
    pickingStartedAt: timestamp("picking_started_at", { withTimezone: true }),
    pickedAt: timestamp("picked_at", { withTimezone: true }),
    checkedByUserId: uuid("checked_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    packedByUserId: uuid("packed_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    packedAt: timestamp("packed_at", { withTimezone: true }),
    shippedByUserId: uuid("shipped_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_outbound_orders_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_outbound_orders_warehouse_order_number").on(table.warehouseId, table.orderNumber),
    foreignKey({
      name: "fk_outbound_orders_warehouse_partner",
      columns: [table.warehouseId, table.partnerId],
      foreignColumns: [partners.warehouseId, partners.id],
    }).onDelete("restrict"),
    index("idx_outbound_orders_warehouse_status_vip_created").on(
      table.warehouseId,
      table.status,
      sql`${table.isVip} DESC`,
      sql`${table.createdAt} DESC`,
      sql`${table.id} DESC`,
    ),
    index("idx_outbound_orders_warehouse_hold")
      .on(table.warehouseId, table.holdKind, table.status)
      .where(sql`${table.holdKind} IS NOT NULL`),
    index("idx_outbound_orders_warehouse_partner").on(table.warehouseId, table.partnerId),
    index("idx_outbound_orders_created_by").on(table.createdByUserId),
    index("idx_outbound_orders_allocated_by")
      .on(table.allocatedByUserId)
      .where(sql`${table.allocatedByUserId} IS NOT NULL`),
    index("idx_outbound_orders_checked_by")
      .on(table.checkedByUserId)
      .where(sql`${table.checkedByUserId} IS NOT NULL`),
    index("idx_outbound_orders_packed_by")
      .on(table.packedByUserId)
      .where(sql`${table.packedByUserId} IS NOT NULL`),
    index("idx_outbound_orders_shipped_by")
      .on(table.shippedByUserId)
      .where(sql`${table.shippedByUserId} IS NOT NULL`),
    index("idx_outbound_orders_cancelled_by")
      .on(table.cancelledByUserId)
      .where(sql`${table.cancelledByUserId} IS NOT NULL`),
    index("idx_outbound_orders_hold_set_by")
      .on(table.holdSetByUserId)
      .where(sql`${table.holdSetByUserId} IS NOT NULL`),
    index("idx_outbound_orders_hold_resolved_by")
      .on(table.holdResolvedByUserId)
      .where(sql`${table.holdResolvedByUserId} IS NOT NULL`),
    check(
      "chk_outbound_orders_order_number_format",
      sql`${table.orderNumber} ~ '^[A-Z0-9_-]{1,40}$'`,
    ),
    check(
      "chk_outbound_orders_status",
      sql`${table.status} IN ('new', 'allocated', 'in_picking', 'picked', 'checked', 'packed', 'shipped', 'cancelled')`,
    ),
    check(
      "chk_outbound_orders_notes_length",
      sql`${table.notes} IS NULL OR char_length(${table.notes}) <= 1000`,
    ),
    check(
      "chk_outbound_orders_hold_kind",
      sql`${table.holdKind} IS NULL OR ${table.holdKind} IN ('checker_discrepancy', 'soft_freeze', 'batch_hold', 'expired_batch')`,
    ),
    check(
      "chk_outbound_orders_hold_stage",
      sql`${table.holdKind} IS NULL OR ${table.status} IN ('in_picking', 'picked', 'checked', 'packed')`,
    ),
    check(
      "chk_outbound_orders_hold_reason_code",
      sql`${table.holdReasonCode} IS NULL OR ${table.holdReasonCode} IN ('missing_units', 'damaged_during_picking', 'wrong_sku_or_batch', 'packaging_damaged', 'bin_soft_frozen', 'batch_on_hold', 'batch_expired', 'other')`,
    ),
    check(
      "chk_outbound_orders_hold_other_explanation",
      sql`${table.holdReasonCode} <> 'other' OR (${table.holdReasonExplanation} IS NOT NULL AND char_length(btrim(${table.holdReasonExplanation})) >= 1)`,
    ),
    check(
      "chk_outbound_orders_hold_resolution_action",
      sql`${table.holdResolutionAction} IS NULL OR ${table.holdResolutionAction} IN ('reallocated_resumed', 'approved_short_ship', 'cancelled')`,
    ),
    check(
      "chk_outbound_orders_hold_resolution_reason_code",
      sql`${table.holdResolutionReasonCode} IS NULL OR ${table.holdResolutionReasonCode} IN ('bin_unfrozen_resumed', 'batch_hold_lifted', 'replenished_reallocated', 'approved_short_ship', 'cancelled_by_supervisor', 'other')`,
    ),
    check(
      "chk_outbound_orders_hold_resolution_other_explanation",
      sql`${table.holdResolutionReasonCode} <> 'other' OR (${table.holdResolutionExplanation} IS NOT NULL AND char_length(btrim(${table.holdResolutionExplanation})) >= 1)`,
    ),
    check(
      "chk_outbound_orders_short_ship_reason_code",
      sql`${table.shortShipReasonCode} IS NULL OR ${table.shortShipReasonCode} IN ('stock_not_found', 'damaged_on_shelf', 'expired_on_shelf', 'batch_hold_blocked', 'partial_stock_approved', 'other')`,
    ),
    check(
      "chk_outbound_orders_short_ship_reason_required",
      sql`${table.isShortShipped} = FALSE OR ${table.shortShipReasonCode} IS NOT NULL`,
    ),
    check(
      "chk_outbound_orders_short_ship_other_explanation",
      sql`${table.shortShipReasonCode} <> 'other' OR (${table.shortShipReasonExplanation} IS NOT NULL AND char_length(btrim(${table.shortShipReasonExplanation})) >= 1)`,
    ),
    check(
      "chk_outbound_orders_cancel_reason_code",
      sql`${table.cancelReasonCode} IS NULL OR ${table.cancelReasonCode} IN ('customer_cancelled', 'out_of_stock_unresolvable', 'damaged_or_expired_lot', 'order_entry_error', 'other')`,
    ),
    check(
      "chk_outbound_orders_cancel_other_explanation",
      sql`${table.cancelReasonCode} <> 'other' OR (${table.cancelReasonExplanation} IS NOT NULL AND char_length(btrim(${table.cancelReasonExplanation})) >= 1)`,
    ),
  ],
);

export const outboundOrderLines = pgTable(
  "outbound_order_lines",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    outboundOrderId: uuid("outbound_order_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    skuPackagingId: uuid("sku_packaging_id"),
    requestedQuantity: integer("requested_quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_outbound_order_lines_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_outbound_order_lines_warehouse_order_sku").on(
      table.warehouseId,
      table.outboundOrderId,
      table.skuId,
    ),
    foreignKey({
      name: "fk_outbound_order_lines_warehouse_order",
      columns: [table.warehouseId, table.outboundOrderId],
      foreignColumns: [outboundOrders.warehouseId, outboundOrders.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_outbound_order_lines_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_order_lines_warehouse_sku_packaging",
      columns: [table.warehouseId, table.skuPackagingId],
      foreignColumns: [skuPackaging.warehouseId, skuPackaging.id],
    }).onDelete("restrict"),
    index("idx_outbound_order_lines_warehouse_order").on(table.warehouseId, table.outboundOrderId),
    index("idx_outbound_order_lines_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_outbound_order_lines_warehouse_sku_packaging")
      .on(table.warehouseId, table.skuPackagingId)
      .where(sql`${table.skuPackagingId} IS NOT NULL`),
    check(
      "chk_outbound_order_lines_requested_quantity_positive",
      sql`${table.requestedQuantity} > 0`,
    ),
  ],
);

export const outboundOrderAllocations = pgTable(
  "outbound_order_allocations",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    outboundOrderId: uuid("outbound_order_id").notNull(),
    outboundOrderLineId: uuid("outbound_order_line_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    stage: varchar("stage", { length: 24 }).notNull(),
    locationType: varchar("location_type", { length: 24 }).notNull(),
    locationId: uuid("location_id").notNull(),
    quantity: integer("quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_outbound_order_allocations_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_outbound_order_allocations_warehouse_order",
      columns: [table.warehouseId, table.outboundOrderId],
      foreignColumns: [outboundOrders.warehouseId, outboundOrders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_order_allocations_warehouse_line",
      columns: [table.warehouseId, table.outboundOrderLineId],
      foreignColumns: [outboundOrderLines.warehouseId, outboundOrderLines.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_order_allocations_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_order_allocations_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    index("idx_outbound_order_allocations_warehouse_order_stage").on(
      table.warehouseId,
      table.outboundOrderId,
      table.stage,
    ),
    index("idx_outbound_order_allocations_warehouse_line").on(
      table.warehouseId,
      table.outboundOrderLineId,
    ),
    index("idx_outbound_order_allocations_warehouse_location_active")
      .on(
        table.warehouseId,
        table.locationType,
        table.locationId,
        table.stage,
        sql`${table.createdAt} ASC`,
        sql`${table.id} ASC`,
      )
      .where(
        sql`${table.stage} IN ('allocated_storage', 'in_cart', 'staged_packing', 'staged_expedition', 'putback_pending')`,
      ),
    index("idx_outbound_order_allocations_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_outbound_order_allocations_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    check(
      "chk_outbound_order_allocations_stage",
      sql`${table.stage} IN ('allocated_storage', 'in_cart', 'staged_packing', 'staged_expedition', 'putback_pending', 'shipped', 'quarantined', 'written_off', 'released')`,
    ),
    check(
      "chk_outbound_order_allocations_location_type",
      sql`${table.locationType} IN ('bin', 'cart_user')`,
    ),
    check(
      "chk_outbound_order_allocations_stage_location_type",
      sql`(${table.stage} = 'in_cart' AND ${table.locationType} = 'cart_user') OR (${table.stage} IN ('allocated_storage', 'staged_packing', 'staged_expedition') AND ${table.locationType} = 'bin') OR (${table.stage} IN ('putback_pending', 'shipped', 'quarantined', 'written_off', 'released') AND ${table.locationType} IN ('bin', 'cart_user'))`,
    ),
    check("chk_outbound_order_allocations_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export const outboundShippingParcels = pgTable(
  "outbound_shipping_parcels",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    outboundOrderId: uuid("outbound_order_id").notNull(),
    parcelSequence: integer("parcel_sequence").notNull(),
    totalParcels: integer("total_parcels").notNull(),
    parcelBarcode: varchar("parcel_barcode", { length: 64 }).notNull(),
    expeditionBinId: uuid("expedition_bin_id").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("active"),
    packedByUserId: uuid("packed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_outbound_shipping_parcels_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_outbound_shipping_parcels_warehouse_barcode").on(
      table.warehouseId,
      table.parcelBarcode,
    ),
    unique("uq_outbound_shipping_parcels_warehouse_order_seq").on(
      table.warehouseId,
      table.outboundOrderId,
      table.parcelSequence,
    ),
    foreignKey({
      name: "fk_outbound_shipping_parcels_warehouse_order",
      columns: [table.warehouseId, table.outboundOrderId],
      foreignColumns: [outboundOrders.warehouseId, outboundOrders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_shipping_parcels_warehouse_expedition_bin",
      columns: [table.warehouseId, table.expeditionBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    index("idx_outbound_shipping_parcels_warehouse_order").on(
      table.warehouseId,
      table.outboundOrderId,
      sql`${table.parcelSequence} ASC`,
    ),
    index("idx_outbound_shipping_parcels_warehouse_expedition_bin").on(
      table.warehouseId,
      table.expeditionBinId,
      table.status,
    ),
    index("idx_outbound_shipping_parcels_packed_by").on(table.packedByUserId),
    check("chk_outbound_shipping_parcels_sequence_positive", sql`${table.parcelSequence} > 0`),
    check(
      "chk_outbound_shipping_parcels_total_bounds",
      sql`${table.totalParcels} > 0 AND ${table.parcelSequence} <= ${table.totalParcels}`,
    ),
    check(
      "chk_outbound_shipping_parcels_barcode_format",
      sql`${table.parcelBarcode} ~ '^[A-Z0-9_-]{1,64}$'`,
    ),
    check(
      "chk_outbound_shipping_parcels_status",
      sql`${table.status} IN ('active', 'shipped', 'voided')`,
    ),
  ],
);

export const outboundShippingParcelItems = pgTable(
  "outbound_shipping_parcel_items",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    parcelId: uuid("parcel_id").notNull(),
    outboundOrderLineId: uuid("outbound_order_line_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    quantity: integer("quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_outbound_shipping_parcel_items_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_outbound_shipping_parcel_items_parcel_line_batch")
      .on(table.warehouseId, table.parcelId, table.outboundOrderLineId, table.batchId)
      .nullsNotDistinct(),
    foreignKey({
      name: "fk_outbound_shipping_parcel_items_warehouse_parcel",
      columns: [table.warehouseId, table.parcelId],
      foreignColumns: [outboundShippingParcels.warehouseId, outboundShippingParcels.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_outbound_shipping_parcel_items_warehouse_line",
      columns: [table.warehouseId, table.outboundOrderLineId],
      foreignColumns: [outboundOrderLines.warehouseId, outboundOrderLines.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_shipping_parcel_items_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_shipping_parcel_items_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    index("idx_outbound_shipping_parcel_items_warehouse_parcel").on(
      table.warehouseId,
      table.parcelId,
    ),
    index("idx_outbound_shipping_parcel_items_warehouse_line").on(
      table.warehouseId,
      table.outboundOrderLineId,
    ),
    index("idx_outbound_shipping_parcel_items_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_outbound_shipping_parcel_items_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    check("chk_outbound_shipping_parcel_items_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export const outboundDiscrepancies = pgTable(
  "outbound_discrepancies",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    outboundOrderId: uuid("outbound_order_id").notNull(),
    outboundOrderLineId: uuid("outbound_order_line_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    sourcePackingBinId: uuid("source_packing_bin_id").notNull(),
    discrepancyKind: varchar("discrepancy_kind", { length: 16 }).notNull(),
    quantity: integer("quantity").notNull(),
    reasonCode: varchar("reason_code", { length: 32 }).notNull(),
    reasonExplanation: text("reason_explanation"),
    reportedByUserId: uuid("reported_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reportedAt: timestamp("reported_at", { withTimezone: true }).notNull().defaultNow(),
    resolutionStatus: varchar("resolution_status", { length: 24 }).notNull().default("open"),
    targetQuarantineBinId: uuid("target_quarantine_bin_id"),
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolutionReasonCode: varchar("resolution_reason_code", { length: 32 }),
    resolutionReasonExplanation: text("resolution_reason_explanation"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_outbound_discrepancies_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_outbound_discrepancies_warehouse_order",
      columns: [table.warehouseId, table.outboundOrderId],
      foreignColumns: [outboundOrders.warehouseId, outboundOrders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_discrepancies_warehouse_line",
      columns: [table.warehouseId, table.outboundOrderLineId],
      foreignColumns: [outboundOrderLines.warehouseId, outboundOrderLines.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_discrepancies_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_discrepancies_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_discrepancies_warehouse_source_bin",
      columns: [table.warehouseId, table.sourcePackingBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_outbound_discrepancies_warehouse_quarantine_bin",
      columns: [table.warehouseId, table.targetQuarantineBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    index("idx_outbound_discrepancies_warehouse_order_status").on(
      table.warehouseId,
      table.outboundOrderId,
      table.resolutionStatus,
    ),
    index("idx_outbound_discrepancies_warehouse_open")
      .on(table.warehouseId, table.resolutionStatus, table.discrepancyKind)
      .where(sql`${table.resolutionStatus} = 'open'`),
    index("idx_outbound_discrepancies_warehouse_line").on(
      table.warehouseId,
      table.outboundOrderLineId,
    ),
    index("idx_outbound_discrepancies_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_outbound_discrepancies_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    index("idx_outbound_discrepancies_warehouse_source_bin").on(
      table.warehouseId,
      table.sourcePackingBinId,
    ),
    index("idx_outbound_discrepancies_warehouse_quarantine_bin")
      .on(table.warehouseId, table.targetQuarantineBinId)
      .where(sql`${table.targetQuarantineBinId} IS NOT NULL`),
    index("idx_outbound_discrepancies_reported_by").on(table.reportedByUserId),
    index("idx_outbound_discrepancies_resolved_by")
      .on(table.resolvedByUserId)
      .where(sql`${table.resolvedByUserId} IS NOT NULL`),
    check(
      "chk_outbound_discrepancies_kind",
      sql`${table.discrepancyKind} IN ('shortage', 'damaged')`,
    ),
    check("chk_outbound_discrepancies_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "chk_outbound_discrepancies_reason_code",
      sql`${table.reasonCode} IN ('missing_units', 'damaged_during_picking', 'wrong_sku_or_batch', 'packaging_damaged', 'other')`,
    ),
    check(
      "chk_outbound_discrepancies_other_explanation",
      sql`${table.reasonCode} <> 'other' OR (${table.reasonExplanation} IS NOT NULL AND char_length(btrim(${table.reasonExplanation})) >= 1)`,
    ),
    check(
      "chk_outbound_discrepancies_resolution_status",
      sql`${table.resolutionStatus} IN ('open', 'resolved_short_ship', 'resolved_cancelled')`,
    ),
    check(
      "chk_outbound_discrepancies_quarantine_bin_kind",
      sql`${table.targetQuarantineBinId} IS NULL OR ${table.discrepancyKind} = 'damaged'`,
    ),
    check(
      "chk_outbound_discrepancies_resolution_reason_code",
      sql`${table.resolutionReasonCode} IS NULL OR ${table.resolutionReasonCode} IN ('bin_unfrozen_resumed', 'batch_hold_lifted', 'replenished_reallocated', 'approved_short_ship', 'cancelled_by_supervisor', 'other')`,
    ),
    check(
      "chk_outbound_discrepancies_resolution_other_explanation",
      sql`${table.resolutionReasonCode} <> 'other' OR (${table.resolutionReasonExplanation} IS NOT NULL AND char_length(btrim(${table.resolutionReasonExplanation})) >= 1)`,
    ),
    check(
      "chk_outbound_discrepancies_resolved_fields",
      sql`(${table.resolutionStatus} = 'open' AND ${table.resolvedByUserId} IS NULL AND ${table.resolvedAt} IS NULL) OR (${table.resolutionStatus} <> 'open' AND ${table.resolvedByUserId} IS NOT NULL AND ${table.resolvedAt} IS NOT NULL AND ${table.resolutionReasonCode} IS NOT NULL)`,
    ),
  ],
);

export type OutboundOrderRecord = typeof outboundOrders.$inferSelect;
export type NewOutboundOrderRecord = typeof outboundOrders.$inferInsert;
export type OutboundOrderLineRecord = typeof outboundOrderLines.$inferSelect;
export type NewOutboundOrderLineRecord = typeof outboundOrderLines.$inferInsert;
export type OutboundOrderAllocationRecord = typeof outboundOrderAllocations.$inferSelect;
export type NewOutboundOrderAllocationRecord = typeof outboundOrderAllocations.$inferInsert;
export type OutboundShippingParcelRecord = typeof outboundShippingParcels.$inferSelect;
export type NewOutboundShippingParcelRecord = typeof outboundShippingParcels.$inferInsert;
export type OutboundShippingParcelItemRecord = typeof outboundShippingParcelItems.$inferSelect;
export type NewOutboundShippingParcelItemRecord = typeof outboundShippingParcelItems.$inferInsert;
export type OutboundDiscrepancyRecord = typeof outboundDiscrepancies.$inferSelect;
export type NewOutboundDiscrepancyRecord = typeof outboundDiscrepancies.$inferInsert;
