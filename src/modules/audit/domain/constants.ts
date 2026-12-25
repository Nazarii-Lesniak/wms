export const MAX_CAMPAIGN_BINS = 100 as const;
export const MAX_BLIND_COUNT_LINES = 500 as const;
export const MAX_UNMATCHED_FINDINGS = 200 as const;
export const PRIOR_VIEW_LOOKBACK_HOURS = 24 as const;
export const MAX_SCAN_CODE_LENGTH = 120 as const;
export const MAX_AUDIT_NOTE_LENGTH = 500 as const;
export const AUDIT_WRITE_RATE_LIMIT = 60 as const;
export const AUDIT_APPROVAL_REASON_CODE = "cycle_count_variance" as const;

export const CYCLE_COUNT_SELECTION_MODES = ["bins", "zone_range", "sku_union"] as const;
export type CycleCountSelectionMode = (typeof CYCLE_COUNT_SELECTION_MODES)[number];

export const CYCLE_COUNT_CAMPAIGN_STATUSES = ["in_progress", "completed", "cancelled"] as const;
export type CycleCountCampaignStatus = (typeof CYCLE_COUNT_CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_BIN_LINK_STATUSES = ["active", "completed", "cancelled", "detached"] as const;
export type CampaignBinLinkStatus = (typeof CAMPAIGN_BIN_LINK_STATUSES)[number];

export const BLIND_RECOUNT_TASK_STATUSES = [
  "open",
  "in_progress",
  "completed",
  "cancelled",
] as const;
export type BlindRecountTaskStatus = (typeof BLIND_RECOUNT_TASK_STATUSES)[number];

export const BLIND_RECOUNT_SOURCE_ORIGINS = [
  "short_pick_freeze",
  "cycle_count_campaign",
  "recount_rejection",
] as const;
export type BlindRecountSourceOrigin = (typeof BLIND_RECOUNT_SOURCE_ORIGINS)[number];

export const DISCREPANCY_ADJUSTMENT_STATUSES = ["pending_review", "approved", "rejected"] as const;
export type DiscrepancyAdjustmentStatus = (typeof DISCREPANCY_ADJUSTMENT_STATUSES)[number];

export const DISCREPANCY_OUTCOME_TAGS = [
  "matched",
  "shorted",
  "missing_in_full",
  "surplus",
] as const;
export type DiscrepancyOutcomeTag = (typeof DISCREPANCY_OUTCOME_TAGS)[number];

export const UNMATCHED_FINDING_KINDS = [
  "defect_in_storage",
  "quarantine_in_storage",
  "unknown_batch",
  "inactive_or_unlisted_sku",
] as const;
export type UnmatchedFindingKind = (typeof UNMATCHED_FINDING_KINDS)[number];

export const REJECTION_REASON_CODES = [
  "count_suspected_error",
  "unmatched_finding_typo",
  "bin_condition_changed",
  "partial_shelf_missed",
  "other",
] as const;
export type RejectionReasonCode = (typeof REJECTION_REASON_CODES)[number];

export const SELF_APPROVAL_BADGES = [
  "sole_supervisor_self_approved",
  "sandbox_self_approved",
] as const;
export type SelfApprovalBadge = (typeof SELF_APPROVAL_BADGES)[number];

export const SELF_APPROVAL_REASON_CODES = [
  "sole_active_supervisor_override",
  "emergency_stock_release",
  "other",
] as const;
export type SelfApprovalReasonCode = (typeof SELF_APPROVAL_REASON_CODES)[number];

export const AUDIT_TASK_RECLAIM_REASON_CODES = [
  "worker_off_shift",
  "lost_device",
  "role_changed",
  "stalled_cart",
  "stalled_recount",
  "other",
] as const;
export type AuditTaskReclaimReasonCode = (typeof AUDIT_TASK_RECLAIM_REASON_CODES)[number];

export const MANUAL_FREEZE_REASON_CODES = [
  "damaged_rack_safety_hazard",
  "quality_contamination_hold",
  "inventory_discrepancy_cycle_count",
  "blocked_access_maintenance",
  "other",
] as const;
export type ManualFreezeReasonCode = (typeof MANUAL_FREEZE_REASON_CODES)[number];

export const AUDIT_FREEZE_RELEASE_REASON_CODES = [
  "issue_resolved_repaired",
  "count_audit_verified",
  "freeze_placed_in_error",
  "cycle_count_cancelled",
  "other",
] as const;
export type AuditFreezeReleaseReasonCode = (typeof AUDIT_FREEZE_RELEASE_REASON_CODES)[number];
