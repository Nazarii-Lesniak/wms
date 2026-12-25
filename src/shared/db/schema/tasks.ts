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
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { batches, skus } from "./catalog";
import { inboundReceiptBatches, quarantineDispositions } from "./inbound";
import { expectedCommitments } from "./inventory";
import { outboundOrders } from "./outbound";
import { bins } from "./topology";
import { warehouses } from "./warehouses";

export const warehouseTasks = pgTable(
  "warehouse_tasks",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    taskType: varchar("task_type", { length: 24 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("open"),
    needsTargetBin: boolean("needs_target_bin").notNull().default(false),
    sourceOrigin: varchar("source_origin", { length: 32 }).notNull(),
    sourceReceiptBatchId: uuid("source_receipt_batch_id"),
    sourceDispositionId: uuid("source_disposition_id"),
    outboundOrderId: uuid("outbound_order_id"),
    isVip: boolean("is_vip").notNull().default(false),
    sourceBinId: uuid("source_bin_id"),
    targetBinId: uuid("target_bin_id"),
    expectedCommitmentId: uuid("expected_commitment_id"),
    skuId: uuid("sku_id"),
    batchId: uuid("batch_id"),
    qualityStatus: varchar("quality_status", { length: 16 }).notNull().default("good"),
    quantity: integer("quantity"),
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    pickedUpAt: timestamp("picked_up_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    overrideReasonCode: varchar("override_reason_code", { length: 32 }),
    overrideReasonExplanation: text("override_reason_explanation"),
    lastReclaimedByUserId: uuid("last_reclaimed_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    lastReclaimedAt: timestamp("last_reclaimed_at", { withTimezone: true }),
    lastReclaimReasonCode: varchar("last_reclaim_reason_code", { length: 32 }),
    lastReclaimReasonExplanation: text("last_reclaim_reason_explanation"),
    claimToken: uuid("claim_token"),
    attemptNumber: integer("attempt_number").notNull().default(1),
    priorAuditorUserId: uuid("prior_auditor_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_warehouse_tasks_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_source_receipt_batch",
      columns: [table.warehouseId, table.sourceReceiptBatchId],
      foreignColumns: [inboundReceiptBatches.warehouseId, inboundReceiptBatches.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_source_disposition",
      columns: [table.warehouseId, table.sourceDispositionId],
      foreignColumns: [quarantineDispositions.warehouseId, quarantineDispositions.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_outbound_order",
      columns: [table.warehouseId, table.outboundOrderId],
      foreignColumns: [outboundOrders.warehouseId, outboundOrders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_source_bin",
      columns: [table.warehouseId, table.sourceBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_target_bin",
      columns: [table.warehouseId, table.targetBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_expected_commitment",
      columns: [table.warehouseId, table.expectedCommitmentId],
      foreignColumns: [expectedCommitments.warehouseId, expectedCommitments.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_warehouse_tasks_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    uniqueIndex("uq_warehouse_tasks_single_active_per_worker")
      .on(table.warehouseId, table.assignedToUserId)
      .where(sql`${table.status} = 'in_progress'`),
    index("idx_warehouse_tasks_warehouse_status_created").on(
      table.warehouseId,
      table.status,
      table.createdAt,
      table.id,
    ),
    index("idx_warehouse_tasks_warehouse_source_bin").on(
      table.warehouseId,
      table.sourceBinId,
      table.status,
    ),
    index("idx_warehouse_tasks_warehouse_target_bin")
      .on(table.warehouseId, table.targetBinId, table.status)
      .where(sql`${table.targetBinId} IS NOT NULL`),
    index("idx_warehouse_tasks_warehouse_expected_commitment")
      .on(table.warehouseId, table.expectedCommitmentId)
      .where(sql`${table.expectedCommitmentId} IS NOT NULL`),
    index("idx_warehouse_tasks_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_warehouse_tasks_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    index("idx_warehouse_tasks_warehouse_source_receipt_batch")
      .on(table.warehouseId, table.sourceReceiptBatchId)
      .where(sql`${table.sourceReceiptBatchId} IS NOT NULL`),
    index("idx_warehouse_tasks_warehouse_source_disposition")
      .on(table.warehouseId, table.sourceDispositionId)
      .where(sql`${table.sourceDispositionId} IS NOT NULL`),
    index("idx_warehouse_tasks_assigned_to_user")
      .on(table.assignedToUserId)
      .where(sql`${table.assignedToUserId} IS NOT NULL`),
    index("idx_warehouse_tasks_last_reclaimed_by")
      .on(table.lastReclaimedByUserId)
      .where(sql`${table.lastReclaimedByUserId} IS NOT NULL`),
    index("idx_warehouse_tasks_created_by").on(table.createdByUserId),
    index("idx_warehouse_tasks_prior_auditor_user")
      .on(table.priorAuditorUserId)
      .where(sql`${table.priorAuditorUserId} IS NOT NULL`),
    uniqueIndex("uq_warehouse_tasks_open_blind_recount_per_bin")
      .on(table.warehouseId, table.sourceBinId)
      .where(
        sql`${table.taskType} = 'blind_recount' AND ${table.status} IN ('open', 'in_progress')`,
      ),
    index("idx_warehouse_tasks_warehouse_queue_vip").on(
      table.warehouseId,
      table.status,
      sql`${table.isVip} DESC`,
      sql`${table.createdAt} ASC`,
      sql`${table.id} ASC`,
    ),
    index("idx_warehouse_tasks_warehouse_outbound_order")
      .on(table.warehouseId, table.outboundOrderId, table.taskType, table.status)
      .where(sql`${table.outboundOrderId} IS NOT NULL`),
    index("idx_warehouse_tasks_warehouse_bound_pending_worker")
      .on(
        table.warehouseId,
        table.assignedToUserId,
        sql`${table.createdAt} ASC`,
        sql`${table.id} ASC`,
      )
      .where(sql`${table.status} = 'bound_pending'`),
    check(
      "chk_warehouse_tasks_task_type",
      sql`${table.taskType} IN ('putaway', 'pick', 'putback', 'blind_recount')`,
    ),
    check(
      "chk_warehouse_tasks_status",
      sql`${table.status} IN ('open', 'in_progress', 'bound_pending', 'completed', 'cancelled')`,
    ),
    check(
      "chk_warehouse_tasks_source_origin_ref",
      sql`(${table.taskType} = 'putaway' AND ${table.sourceOrigin} = 'inbound_receipt' AND ${table.sourceReceiptBatchId} IS NOT NULL AND ${table.sourceDispositionId} IS NULL AND ${table.outboundOrderId} IS NULL) OR (${table.taskType} = 'putaway' AND ${table.sourceOrigin} = 'quarantine_release' AND ${table.sourceDispositionId} IS NOT NULL AND ${table.sourceReceiptBatchId} IS NULL AND ${table.outboundOrderId} IS NULL) OR (${table.taskType} = 'pick' AND ${table.sourceOrigin} = 'outbound_order' AND ${table.outboundOrderId} IS NOT NULL AND ${table.sourceReceiptBatchId} IS NULL AND ${table.sourceDispositionId} IS NULL) OR (${table.taskType} = 'putback' AND ${table.sourceOrigin} IN ('outbound_cancel_cart', 'outbound_cancel_staging') AND ${table.outboundOrderId} IS NOT NULL AND ${table.sourceReceiptBatchId} IS NULL AND ${table.sourceDispositionId} IS NULL) OR (${table.taskType} = 'blind_recount' AND ${table.sourceOrigin} IN ('short_pick_freeze', 'cycle_count_campaign', 'recount_rejection') AND ${table.sourceBinId} IS NOT NULL AND ${table.sourceReceiptBatchId} IS NULL AND ${table.sourceDispositionId} IS NULL)`,
    ),
    check(
      "chk_warehouse_tasks_type_columns",
      sql`(${table.taskType} = 'putaway' AND ${table.sourceBinId} IS NOT NULL AND ${table.skuId} IS NOT NULL AND ${table.quantity} IS NOT NULL AND ${table.quantity} > 0) OR (${table.taskType} = 'putback' AND ${table.skuId} IS NOT NULL AND ${table.quantity} IS NOT NULL AND ${table.quantity} > 0 AND ((${table.sourceOrigin} = 'outbound_cancel_staging' AND ${table.sourceBinId} IS NOT NULL) OR (${table.sourceOrigin} = 'outbound_cancel_cart' AND ${table.sourceBinId} IS NULL))) OR (${table.taskType} = 'pick' AND ${table.outboundOrderId} IS NOT NULL AND ${table.sourceBinId} IS NULL AND ${table.targetBinId} IS NULL AND ${table.skuId} IS NULL AND ${table.batchId} IS NULL AND ${table.quantity} IS NULL AND ${table.needsTargetBin} = FALSE) OR (${table.taskType} = 'blind_recount' AND ${table.sourceBinId} IS NOT NULL AND ${table.targetBinId} IS NULL AND ${table.skuId} IS NULL AND ${table.batchId} IS NULL AND ${table.quantity} IS NULL AND ${table.needsTargetBin} = FALSE)`,
    ),
    check("chk_warehouse_tasks_quality_status", sql`${table.qualityStatus} IN ('good')`),
    check(
      "chk_warehouse_tasks_quantity_positive",
      sql`${table.quantity} IS NULL OR ${table.quantity} > 0`,
    ),
    check(
      "chk_warehouse_tasks_in_progress_assignee",
      sql`${table.status} NOT IN ('in_progress', 'bound_pending') OR ${table.assignedToUserId} IS NOT NULL`,
    ),
    check(
      "chk_warehouse_tasks_open_unassigned",
      sql`${table.status} <> 'open' OR (${table.assignedToUserId} IS NULL AND ${table.pickedUpAt} IS NULL)`,
    ),
    check(
      "chk_warehouse_tasks_bound_pending_putback",
      sql`${table.status} <> 'bound_pending' OR (${table.taskType} = 'putback' AND ${table.sourceOrigin} = 'outbound_cancel_cart')`,
    ),
    check(
      "chk_warehouse_tasks_needs_target_bin_shape",
      sql`${table.taskType} NOT IN ('putaway', 'putback') OR ((${table.needsTargetBin} = TRUE AND ${table.targetBinId} IS NULL) OR (${table.needsTargetBin} = FALSE AND (${table.status} IN ('completed', 'cancelled') OR ${table.targetBinId} IS NOT NULL)))`,
    ),
    check(
      "chk_warehouse_tasks_override_reason_code",
      sql`${table.overrideReasonCode} IS NULL OR ${table.overrideReasonCode} IN ('bin_physically_full', 'bin_obstructed', 'damaged_rack', 'closer_slot', 'other')`,
    ),
    check(
      "chk_warehouse_tasks_override_other_explanation",
      sql`${table.overrideReasonCode} <> 'other' OR (${table.overrideReasonExplanation} IS NOT NULL AND char_length(btrim(${table.overrideReasonExplanation})) >= 1)`,
    ),
    check(
      "chk_warehouse_tasks_reclaim_reason_code",
      sql`${table.lastReclaimReasonCode} IS NULL OR ${table.lastReclaimReasonCode} IN ('worker_off_shift', 'lost_device', 'role_changed', 'stalled_cart', 'stalled_recount', 'other')`,
    ),
    check("chk_warehouse_tasks_attempt_number_positive", sql`${table.attemptNumber} >= 1`),
    check(
      "chk_warehouse_tasks_recount_rejection_attempt",
      sql`${table.sourceOrigin} <> 'recount_rejection' OR (${table.attemptNumber} >= 2 AND ${table.priorAuditorUserId} IS NOT NULL)`,
    ),
    check(
      "chk_warehouse_tasks_in_progress_blind_recount_token",
      sql`${table.taskType} <> 'blind_recount' OR ${table.status} <> 'in_progress' OR ${table.claimToken} IS NOT NULL`,
    ),
    check(
      "chk_warehouse_tasks_reclaim_other_explanation",
      sql`${table.lastReclaimReasonCode} <> 'other' OR (${table.lastReclaimReasonExplanation} IS NOT NULL AND char_length(btrim(${table.lastReclaimReasonExplanation})) >= 1)`,
    ),
  ],
);

export type WarehouseTaskRecord = typeof warehouseTasks.$inferSelect;
export type NewWarehouseTaskRecord = typeof warehouseTasks.$inferInsert;
