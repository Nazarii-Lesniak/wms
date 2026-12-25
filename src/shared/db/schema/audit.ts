import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { batches, skus } from "./catalog";
import { warehouseTasks } from "./tasks";
import { bins, zones } from "./topology";
import { warehouses } from "./warehouses";

export const cycleCountCampaigns = pgTable(
  "cycle_count_campaigns",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 120 }).notNull(),
    selectionMode: varchar("selection_mode", { length: 24 }).notNull(),
    isSkuScoped: boolean("is_sku_scoped").notNull().default(false),
    targetZoneId: uuid("target_zone_id"),
    targetAisleFrom: varchar("target_aisle_from", { length: 4 }),
    targetAisleTo: varchar("target_aisle_to", { length: 4 }),
    targetSkuIds: uuid("target_sku_ids").array().notNull().default(sql`'{}'::UUID[]`),
    status: varchar("status", { length: 24 }).notNull().default("in_progress"),
    totalBinsCount: integer("total_bins_count").notNull(),
    completedBinsCount: integer("completed_bins_count").notNull().default(0),
    cancelledBinsCount: integer("cancelled_bins_count").notNull().default(0),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_cycle_count_campaigns_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_cycle_count_campaigns_warehouse_target_zone",
      columns: [table.warehouseId, table.targetZoneId],
      foreignColumns: [zones.warehouseId, zones.id],
    }).onDelete("restrict"),
    index("idx_cycle_count_campaigns_warehouse_status_created").on(
      table.warehouseId,
      table.status,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("idx_cycle_count_campaigns_warehouse_target_zone")
      .on(table.warehouseId, table.targetZoneId)
      .where(sql`${table.targetZoneId} IS NOT NULL`),
    index("idx_cycle_count_campaigns_created_by").on(table.createdByUserId),
    check(
      "chk_cycle_count_campaigns_title_length",
      sql`char_length(btrim(${table.title})) BETWEEN 1 AND 120`,
    ),
    check(
      "chk_cycle_count_campaigns_selection_mode",
      sql`${table.selectionMode} IN ('bins', 'zone_range', 'sku_union')`,
    ),
    check(
      "chk_cycle_count_campaigns_is_sku_scoped_matches",
      sql`${table.isSkuScoped} = (${table.selectionMode} = 'sku_union')`,
    ),
    check(
      "chk_cycle_count_campaigns_aisle_from_format",
      sql`${table.targetAisleFrom} IS NULL OR ${table.targetAisleFrom} ~ '^[A-Z0-9]{1,4}$'`,
    ),
    check(
      "chk_cycle_count_campaigns_aisle_to_format",
      sql`${table.targetAisleTo} IS NULL OR ${table.targetAisleTo} ~ '^[A-Z0-9]{1,4}$'`,
    ),
    check(
      "chk_cycle_count_campaigns_selection_shape",
      sql`(${table.selectionMode} = 'bins' AND ${table.targetZoneId} IS NULL AND ${table.targetAisleFrom} IS NULL AND ${table.targetAisleTo} IS NULL AND cardinality(${table.targetSkuIds}) = 0) OR (${table.selectionMode} = 'zone_range' AND ${table.targetZoneId} IS NOT NULL AND cardinality(${table.targetSkuIds}) = 0) OR (${table.selectionMode} = 'sku_union' AND ${table.targetZoneId} IS NULL AND ${table.targetAisleFrom} IS NULL AND ${table.targetAisleTo} IS NULL AND cardinality(${table.targetSkuIds}) >= 1)`,
    ),
    check(
      "chk_cycle_count_campaigns_status",
      sql`${table.status} IN ('in_progress', 'completed', 'cancelled')`,
    ),
    check(
      "chk_cycle_count_campaigns_bin_counts",
      sql`${table.totalBinsCount} BETWEEN 1 AND 100 AND ${table.completedBinsCount} >= 0 AND ${table.cancelledBinsCount} >= 0 AND ${table.completedBinsCount} + ${table.cancelledBinsCount} <= ${table.totalBinsCount}`,
    ),
    check(
      "chk_cycle_count_campaigns_status_timestamps",
      sql`(${table.status} = 'in_progress' AND ${table.completedAt} IS NULL AND ${table.cancelledAt} IS NULL) OR (${table.status} = 'completed' AND ${table.completedAt} IS NOT NULL AND ${table.cancelledAt} IS NULL) OR (${table.status} = 'cancelled' AND ${table.cancelledAt} IS NOT NULL AND ${table.completedAt} IS NULL)`,
    ),
  ],
);

export const discrepancyAdjustments = pgTable(
  "discrepancy_adjustments",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    binId: uuid("bin_id").notNull(),
    warehouseTaskId: uuid("warehouse_task_id").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("pending_review"),
    countedByUserId: uuid("counted_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    countedAt: timestamp("counted_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedEmptyBin: boolean("confirmed_empty_bin").notNull().default(false),
    priorBalanceViewedFlag: boolean("prior_balance_viewed_flag").notNull().default(false),
    priorBalanceViewedAt: timestamp("prior_balance_viewed_at", { withTimezone: true }),
    sameAuditorRecountBadge: boolean("same_auditor_recount_badge").notNull().default(false),
    defaultQuarantineBinId: uuid("default_quarantine_bin_id"),
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    approvalReasonCode: varchar("approval_reason_code", { length: 32 }),
    selfApprovalBadge: varchar("self_approval_badge", { length: 32 }),
    selfApprovalReasonCode: varchar("self_approval_reason_code", { length: 48 }),
    selfApprovalExplanation: text("self_approval_explanation"),
    rejectionReasonCode: varchar("rejection_reason_code", { length: 32 }),
    rejectionReasonExplanation: text("rejection_reason_explanation"),
    nextRecountTaskId: uuid("next_recount_task_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_discrepancy_adjustments_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_discrepancy_adjustments_warehouse_task").on(
      table.warehouseId,
      table.warehouseTaskId,
    ),
    foreignKey({
      name: "fk_discrepancy_adjustments_warehouse_bin",
      columns: [table.warehouseId, table.binId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_discrepancy_adjustments_warehouse_task",
      columns: [table.warehouseId, table.warehouseTaskId],
      foreignColumns: [warehouseTasks.warehouseId, warehouseTasks.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_discrepancy_adjustments_warehouse_default_quarantine_bin",
      columns: [table.warehouseId, table.defaultQuarantineBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_discrepancy_adjustments_warehouse_next_recount_task",
      columns: [table.warehouseId, table.nextRecountTaskId],
      foreignColumns: [warehouseTasks.warehouseId, warehouseTasks.id],
    }).onDelete("restrict"),
    uniqueIndex("uq_discrepancy_adjustments_pending_per_bin")
      .on(table.warehouseId, table.binId)
      .where(sql`${table.status} = 'pending_review'`),
    index("idx_discrepancy_adjustments_warehouse_status_created").on(
      table.warehouseId,
      table.status,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("idx_discrepancy_adjustments_warehouse_bin").on(
      table.warehouseId,
      table.binId,
      table.createdAt.desc(),
    ),
    index("idx_discrepancy_adjustments_counted_by").on(table.countedByUserId),
    index("idx_discrepancy_adjustments_resolved_by")
      .on(table.resolvedByUserId)
      .where(sql`${table.resolvedByUserId} IS NOT NULL`),
    index("idx_discrepancy_adjustments_default_quarantine_bin")
      .on(table.warehouseId, table.defaultQuarantineBinId)
      .where(sql`${table.defaultQuarantineBinId} IS NOT NULL`),
    index("idx_discrepancy_adjustments_next_recount_task")
      .on(table.warehouseId, table.nextRecountTaskId)
      .where(sql`${table.nextRecountTaskId} IS NOT NULL`),
    check("chk_discrepancy_adjustments_attempt_positive", sql`${table.attemptNumber} >= 1`),
    check(
      "chk_discrepancy_adjustments_status",
      sql`${table.status} IN ('pending_review', 'approved', 'rejected')`,
    ),
    check(
      "chk_discrepancy_adjustments_prior_view_pair",
      sql`(${table.priorBalanceViewedFlag} = FALSE AND ${table.priorBalanceViewedAt} IS NULL) OR (${table.priorBalanceViewedFlag} = TRUE AND ${table.priorBalanceViewedAt} IS NOT NULL)`,
    ),
    check(
      "chk_discrepancy_adjustments_approval_reason",
      sql`${table.approvalReasonCode} IS NULL OR ${table.approvalReasonCode} = 'cycle_count_variance'`,
    ),
    check(
      "chk_discrepancy_adjustments_self_approval_badge",
      sql`${table.selfApprovalBadge} IS NULL OR ${table.selfApprovalBadge} IN ('sole_supervisor_self_approved', 'sandbox_self_approved')`,
    ),
    check(
      "chk_discrepancy_adjustments_self_approval_reason",
      sql`${table.selfApprovalReasonCode} IS NULL OR ${table.selfApprovalReasonCode} IN ('sole_active_supervisor_override', 'emergency_stock_release', 'other')`,
    ),
    check(
      "chk_discrepancy_adjustments_self_approval_explanation_length",
      sql`${table.selfApprovalExplanation} IS NULL OR char_length(btrim(${table.selfApprovalExplanation})) <= 500`,
    ),
    check(
      "chk_discrepancy_adjustments_sole_supervisor_fields",
      sql`${table.selfApprovalBadge} <> 'sole_supervisor_self_approved' OR (${table.selfApprovalReasonCode} IS NOT NULL AND ${table.selfApprovalExplanation} IS NOT NULL AND char_length(btrim(${table.selfApprovalExplanation})) BETWEEN 1 AND 500)`,
    ),
    check(
      "chk_discrepancy_adjustments_rejection_reason",
      sql`${table.rejectionReasonCode} IS NULL OR ${table.rejectionReasonCode} IN ('count_suspected_error', 'unmatched_finding_typo', 'bin_condition_changed', 'partial_shelf_missed', 'other')`,
    ),
    check(
      "chk_discrepancy_adjustments_rejection_explanation_length",
      sql`${table.rejectionReasonExplanation} IS NULL OR char_length(btrim(${table.rejectionReasonExplanation})) <= 500`,
    ),
    check(
      "chk_discrepancy_adjustments_rejection_other_required",
      sql`${table.rejectionReasonCode} IS NULL OR ${table.rejectionReasonCode} <> 'other' OR (${table.rejectionReasonExplanation} IS NOT NULL AND char_length(btrim(${table.rejectionReasonExplanation})) BETWEEN 1 AND 500)`,
    ),
    check(
      "chk_discrepancy_adjustments_resolution_shape",
      sql`(${table.status} = 'pending_review' AND ${table.resolvedByUserId} IS NULL AND ${table.resolvedAt} IS NULL AND ${table.approvalReasonCode} IS NULL AND ${table.selfApprovalBadge} IS NULL AND ${table.selfApprovalReasonCode} IS NULL AND ${table.selfApprovalExplanation} IS NULL AND ${table.rejectionReasonCode} IS NULL AND ${table.rejectionReasonExplanation} IS NULL AND ${table.nextRecountTaskId} IS NULL) OR (${table.status} = 'approved' AND ${table.resolvedByUserId} IS NOT NULL AND ${table.resolvedAt} IS NOT NULL AND ${table.approvalReasonCode} = 'cycle_count_variance' AND ${table.rejectionReasonCode} IS NULL AND ${table.rejectionReasonExplanation} IS NULL AND ${table.nextRecountTaskId} IS NULL) OR (${table.status} = 'rejected' AND ${table.resolvedByUserId} IS NOT NULL AND ${table.resolvedAt} IS NOT NULL AND ${table.approvalReasonCode} IS NULL AND ${table.selfApprovalBadge} IS NULL AND ${table.selfApprovalReasonCode} IS NULL AND ${table.selfApprovalExplanation} IS NULL AND ${table.rejectionReasonCode} IS NOT NULL AND ${table.nextRecountTaskId} IS NOT NULL)`,
    ),
  ],
);

export const cycleCountCampaignBins = pgTable(
  "cycle_count_campaign_bins",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").notNull(),
    binId: uuid("bin_id").notNull(),
    linkStatus: varchar("link_status", { length: 24 }).notNull().default("active"),
    warehouseTaskId: uuid("warehouse_task_id"),
    discrepancyAdjustmentId: uuid("discrepancy_adjustment_id"),
    isSharedLink: boolean("is_shared_link").notNull().default(false),
    hadAllocatedWarning: boolean("had_allocated_warning").notNull().default(false),
    hadExpectedWarning: boolean("had_expected_warning").notNull().default(false),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_cycle_count_campaign_bins_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_cycle_count_campaign_bins_campaign_bin").on(
      table.warehouseId,
      table.campaignId,
      table.binId,
    ),
    foreignKey({
      name: "fk_cycle_count_campaign_bins_warehouse_campaign",
      columns: [table.warehouseId, table.campaignId],
      foreignColumns: [cycleCountCampaigns.warehouseId, cycleCountCampaigns.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_cycle_count_campaign_bins_warehouse_bin",
      columns: [table.warehouseId, table.binId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_cycle_count_campaign_bins_warehouse_task",
      columns: [table.warehouseId, table.warehouseTaskId],
      foreignColumns: [warehouseTasks.warehouseId, warehouseTasks.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_cycle_count_campaign_bins_warehouse_adjustment",
      columns: [table.warehouseId, table.discrepancyAdjustmentId],
      foreignColumns: [discrepancyAdjustments.warehouseId, discrepancyAdjustments.id],
    }).onDelete("restrict"),
    index("idx_cycle_count_campaign_bins_warehouse_campaign_status").on(
      table.warehouseId,
      table.campaignId,
      table.linkStatus,
    ),
    index("idx_cycle_count_campaign_bins_warehouse_bin").on(
      table.warehouseId,
      table.binId,
      table.linkStatus,
    ),
    index("idx_cycle_count_campaign_bins_warehouse_task")
      .on(table.warehouseId, table.warehouseTaskId)
      .where(sql`${table.warehouseTaskId} IS NOT NULL`),
    index("idx_cycle_count_campaign_bins_warehouse_adjustment")
      .on(table.warehouseId, table.discrepancyAdjustmentId)
      .where(sql`${table.discrepancyAdjustmentId} IS NOT NULL`),
    index("idx_cycle_count_campaign_bins_cancelled_by")
      .on(table.cancelledByUserId)
      .where(sql`${table.cancelledByUserId} IS NOT NULL`),
    check(
      "chk_cycle_count_campaign_bins_link_status",
      sql`${table.linkStatus} IN ('active', 'completed', 'cancelled', 'detached')`,
    ),
    check(
      "chk_cycle_count_campaign_bins_active_target",
      sql`${table.linkStatus} <> 'active' OR ${table.warehouseTaskId} IS NOT NULL OR ${table.discrepancyAdjustmentId} IS NOT NULL`,
    ),
    check(
      "chk_cycle_count_campaign_bins_status_timestamps",
      sql`(${table.linkStatus} = 'active' AND ${table.settledAt} IS NULL AND ${table.cancelledByUserId} IS NULL AND ${table.cancelledAt} IS NULL) OR (${table.linkStatus} = 'completed' AND ${table.settledAt} IS NOT NULL AND ${table.cancelledByUserId} IS NULL AND ${table.cancelledAt} IS NULL) OR (${table.linkStatus} IN ('cancelled', 'detached') AND ${table.settledAt} IS NULL AND ${table.cancelledByUserId} IS NOT NULL AND ${table.cancelledAt} IS NOT NULL)`,
    ),
  ],
);

export const discrepancyAdjustmentLines = pgTable(
  "discrepancy_adjustment_lines",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    discrepancyAdjustmentId: uuid("discrepancy_adjustment_id").notNull(),
    skuId: uuid("sku_id").notNull(),
    batchId: uuid("batch_id"),
    qualityStatus: varchar("quality_status", { length: 16 }).notNull(),
    expectedQuantity: integer("expected_quantity").notNull(),
    countedQuantity: integer("counted_quantity").notNull(),
    varianceQuantity: integer("variance_quantity").notNull(),
    outcomeTag: varchar("outcome_tag", { length: 24 }).notNull(),
    targetQuarantineBinId: uuid("target_quarantine_bin_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_discrepancy_adjustment_lines_warehouse_id_id").on(table.warehouseId, table.id),
    unique("uq_discrepancy_adjustment_lines_natural_key")
      .on(
        table.warehouseId,
        table.discrepancyAdjustmentId,
        table.skuId,
        table.batchId,
        table.qualityStatus,
      )
      .nullsNotDistinct(),
    foreignKey({
      name: "fk_discrepancy_adjustment_lines_warehouse_adjustment",
      columns: [table.warehouseId, table.discrepancyAdjustmentId],
      foreignColumns: [discrepancyAdjustments.warehouseId, discrepancyAdjustments.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_discrepancy_adjustment_lines_warehouse_sku",
      columns: [table.warehouseId, table.skuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_discrepancy_adjustment_lines_warehouse_batch",
      columns: [table.warehouseId, table.batchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_discrepancy_adjustment_lines_warehouse_quarantine_bin",
      columns: [table.warehouseId, table.targetQuarantineBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    index("idx_discrepancy_adjustment_lines_warehouse_adjustment").on(
      table.warehouseId,
      table.discrepancyAdjustmentId,
    ),
    index("idx_discrepancy_adjustment_lines_warehouse_sku").on(table.warehouseId, table.skuId),
    index("idx_discrepancy_adjustment_lines_warehouse_batch")
      .on(table.warehouseId, table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    index("idx_discrepancy_adjustment_lines_quarantine_bin")
      .on(table.warehouseId, table.targetQuarantineBinId)
      .where(sql`${table.targetQuarantineBinId} IS NOT NULL`),
    check(
      "chk_discrepancy_adjustment_lines_quality_status",
      sql`${table.qualityStatus} IN ('good', 'defect', 'quarantine')`,
    ),
    check(
      "chk_discrepancy_adjustment_lines_quantities_non_negative",
      sql`${table.expectedQuantity} >= 0 AND ${table.countedQuantity} >= 0`,
    ),
    check(
      "chk_discrepancy_adjustment_lines_variance_math",
      sql`${table.varianceQuantity} = ${table.countedQuantity} - ${table.expectedQuantity}`,
    ),
    check(
      "chk_discrepancy_adjustment_lines_outcome_tag",
      sql`(${table.outcomeTag} = 'matched' AND ${table.varianceQuantity} = 0) OR (${table.outcomeTag} = 'missing_in_full' AND ${table.expectedQuantity} > 0 AND ${table.countedQuantity} = 0) OR (${table.outcomeTag} = 'shorted' AND ${table.countedQuantity} > 0 AND ${table.countedQuantity} < ${table.expectedQuantity}) OR (${table.outcomeTag} = 'surplus' AND ${table.countedQuantity} > ${table.expectedQuantity})`,
    ),
  ],
);

export const unmatchedFindings = pgTable(
  "unmatched_findings",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    discrepancyAdjustmentId: uuid("discrepancy_adjustment_id").notNull(),
    findingKind: varchar("finding_kind", { length: 32 }).notNull(),
    scannedSkuCode: varchar("scanned_sku_code", { length: 120 }),
    scannedBatchCode: varchar("scanned_batch_code", { length: 120 }),
    quantity: integer("quantity").notNull(),
    note: text("note"),
    linkedSkuId: uuid("linked_sku_id"),
    linkedBatchId: uuid("linked_batch_id"),
    relinkedByUserId: uuid("relinked_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    relinkedAt: timestamp("relinked_at", { withTimezone: true }),
    targetQuarantineBinId: uuid("target_quarantine_bin_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_unmatched_findings_warehouse_id_id").on(table.warehouseId, table.id),
    foreignKey({
      name: "fk_unmatched_findings_warehouse_adjustment",
      columns: [table.warehouseId, table.discrepancyAdjustmentId],
      foreignColumns: [discrepancyAdjustments.warehouseId, discrepancyAdjustments.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_unmatched_findings_warehouse_linked_sku",
      columns: [table.warehouseId, table.linkedSkuId],
      foreignColumns: [skus.warehouseId, skus.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_unmatched_findings_warehouse_linked_batch",
      columns: [table.warehouseId, table.linkedBatchId],
      foreignColumns: [batches.warehouseId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_unmatched_findings_warehouse_quarantine_bin",
      columns: [table.warehouseId, table.targetQuarantineBinId],
      foreignColumns: [bins.warehouseId, bins.id],
    }).onDelete("restrict"),
    index("idx_unmatched_findings_warehouse_adjustment").on(
      table.warehouseId,
      table.discrepancyAdjustmentId,
    ),
    index("idx_unmatched_findings_warehouse_linked_sku")
      .on(table.warehouseId, table.linkedSkuId)
      .where(sql`${table.linkedSkuId} IS NOT NULL`),
    index("idx_unmatched_findings_warehouse_linked_batch")
      .on(table.warehouseId, table.linkedBatchId)
      .where(sql`${table.linkedBatchId} IS NOT NULL`),
    index("idx_unmatched_findings_relinked_by")
      .on(table.relinkedByUserId)
      .where(sql`${table.relinkedByUserId} IS NOT NULL`),
    index("idx_unmatched_findings_quarantine_bin")
      .on(table.warehouseId, table.targetQuarantineBinId)
      .where(sql`${table.targetQuarantineBinId} IS NOT NULL`),
    check(
      "chk_unmatched_findings_kind",
      sql`${table.findingKind} IN ('defect_in_storage', 'quarantine_in_storage', 'unknown_batch', 'inactive_or_unlisted_sku')`,
    ),
    check(
      "chk_unmatched_findings_scanned_sku_length",
      sql`${table.scannedSkuCode} IS NULL OR char_length(btrim(${table.scannedSkuCode})) BETWEEN 1 AND 120`,
    ),
    check(
      "chk_unmatched_findings_scanned_batch_length",
      sql`${table.scannedBatchCode} IS NULL OR char_length(btrim(${table.scannedBatchCode})) BETWEEN 1 AND 120`,
    ),
    check(
      "chk_unmatched_findings_sku_present",
      sql`${table.scannedSkuCode} IS NOT NULL OR ${table.linkedSkuId} IS NOT NULL`,
    ),
    check("chk_unmatched_findings_quantity_positive", sql`${table.quantity} >= 1`),
    check(
      "chk_unmatched_findings_note_length",
      sql`${table.note} IS NULL OR char_length(btrim(${table.note})) <= 500`,
    ),
    check(
      "chk_unmatched_findings_relink_pair",
      sql`(${table.relinkedByUserId} IS NULL AND ${table.relinkedAt} IS NULL) OR (${table.relinkedByUserId} IS NOT NULL AND ${table.relinkedAt} IS NOT NULL)`,
    ),
  ],
);

export const auditBalanceViewLogs = pgTable(
  "audit_balance_view_logs",
  {
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.warehouseId, table.userId] }),
    index("idx_audit_balance_view_logs_user_id").on(table.userId),
  ],
);

export type CycleCountCampaignRecord = typeof cycleCountCampaigns.$inferSelect;
export type NewCycleCountCampaignRecord = typeof cycleCountCampaigns.$inferInsert;
export type DiscrepancyAdjustmentRecord = typeof discrepancyAdjustments.$inferSelect;
export type NewDiscrepancyAdjustmentRecord = typeof discrepancyAdjustments.$inferInsert;
export type CycleCountCampaignBinRecord = typeof cycleCountCampaignBins.$inferSelect;
export type NewCycleCountCampaignBinRecord = typeof cycleCountCampaignBins.$inferInsert;
export type DiscrepancyAdjustmentLineRecord = typeof discrepancyAdjustmentLines.$inferSelect;
export type NewDiscrepancyAdjustmentLineRecord = typeof discrepancyAdjustmentLines.$inferInsert;
export type UnmatchedFindingRecord = typeof unmatchedFindings.$inferSelect;
export type NewUnmatchedFindingRecord = typeof unmatchedFindings.$inferInsert;
export type AuditBalanceViewLogRecord = typeof auditBalanceViewLogs.$inferSelect;
export type NewAuditBalanceViewLogRecord = typeof auditBalanceViewLogs.$inferInsert;
