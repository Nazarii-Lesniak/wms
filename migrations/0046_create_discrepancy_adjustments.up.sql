CREATE TABLE IF NOT EXISTS discrepancy_adjustments (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  bin_id UUID NOT NULL,
  warehouse_task_id UUID NOT NULL,
  attempt_number INTEGER NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending_review',
  counted_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  counted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_empty_bin BOOLEAN NOT NULL DEFAULT FALSE,
  prior_balance_viewed_flag BOOLEAN NOT NULL DEFAULT FALSE,
  prior_balance_viewed_at TIMESTAMPTZ,
  same_auditor_recount_badge BOOLEAN NOT NULL DEFAULT FALSE,
  default_quarantine_bin_id UUID,
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  resolved_at TIMESTAMPTZ,
  approval_reason_code VARCHAR(32),
  self_approval_badge VARCHAR(32),
  self_approval_reason_code VARCHAR(48),
  self_approval_explanation TEXT,
  rejection_reason_code VARCHAR(32),
  rejection_reason_explanation TEXT,
  next_recount_task_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_discrepancy_adjustments_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_discrepancy_adjustments_warehouse_task UNIQUE (warehouse_id, warehouse_task_id),
  CONSTRAINT fk_discrepancy_adjustments_warehouse_bin FOREIGN KEY (warehouse_id, bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_discrepancy_adjustments_warehouse_task FOREIGN KEY (warehouse_id, warehouse_task_id)
    REFERENCES warehouse_tasks(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_discrepancy_adjustments_warehouse_default_quarantine_bin FOREIGN KEY (warehouse_id, default_quarantine_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_discrepancy_adjustments_warehouse_next_recount_task FOREIGN KEY (warehouse_id, next_recount_task_id)
    REFERENCES warehouse_tasks(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_discrepancy_adjustments_attempt_positive CHECK (attempt_number >= 1),
  CONSTRAINT chk_discrepancy_adjustments_status CHECK (
    status IN ('pending_review', 'approved', 'rejected')
  ),
  CONSTRAINT chk_discrepancy_adjustments_prior_view_pair CHECK (
    (prior_balance_viewed_flag = FALSE AND prior_balance_viewed_at IS NULL)
    OR (prior_balance_viewed_flag = TRUE AND prior_balance_viewed_at IS NOT NULL)
  ),
  CONSTRAINT chk_discrepancy_adjustments_approval_reason CHECK (
    approval_reason_code IS NULL OR approval_reason_code = 'cycle_count_variance'
  ),
  CONSTRAINT chk_discrepancy_adjustments_self_approval_badge CHECK (
    self_approval_badge IS NULL
    OR self_approval_badge IN ('sole_supervisor_self_approved', 'sandbox_self_approved')
  ),
  CONSTRAINT chk_discrepancy_adjustments_self_approval_reason CHECK (
    self_approval_reason_code IS NULL
    OR self_approval_reason_code IN (
      'sole_active_supervisor_override',
      'emergency_stock_release',
      'other'
    )
  ),
  CONSTRAINT chk_discrepancy_adjustments_self_approval_explanation_length CHECK (
    self_approval_explanation IS NULL
    OR char_length(btrim(self_approval_explanation)) <= 500
  ),
  CONSTRAINT chk_discrepancy_adjustments_sole_supervisor_fields CHECK (
    self_approval_badge <> 'sole_supervisor_self_approved'
    OR (
      self_approval_reason_code IS NOT NULL
      AND self_approval_explanation IS NOT NULL
      AND char_length(btrim(self_approval_explanation)) BETWEEN 1 AND 500
    )
  ),
  CONSTRAINT chk_discrepancy_adjustments_rejection_reason CHECK (
    rejection_reason_code IS NULL
    OR rejection_reason_code IN (
      'count_suspected_error',
      'unmatched_finding_typo',
      'bin_condition_changed',
      'partial_shelf_missed',
      'other'
    )
  ),
  CONSTRAINT chk_discrepancy_adjustments_rejection_explanation_length CHECK (
    rejection_reason_explanation IS NULL
    OR char_length(btrim(rejection_reason_explanation)) <= 500
  ),
  CONSTRAINT chk_discrepancy_adjustments_rejection_other_required CHECK (
    rejection_reason_code IS NULL
    OR rejection_reason_code <> 'other'
    OR (
      rejection_reason_explanation IS NOT NULL
      AND char_length(btrim(rejection_reason_explanation)) BETWEEN 1 AND 500
    )
  ),
  CONSTRAINT chk_discrepancy_adjustments_resolution_shape CHECK (
    (
      status = 'pending_review'
      AND resolved_by_user_id IS NULL
      AND resolved_at IS NULL
      AND approval_reason_code IS NULL
      AND self_approval_badge IS NULL
      AND self_approval_reason_code IS NULL
      AND self_approval_explanation IS NULL
      AND rejection_reason_code IS NULL
      AND rejection_reason_explanation IS NULL
      AND next_recount_task_id IS NULL
    )
    OR (
      status = 'approved'
      AND resolved_by_user_id IS NOT NULL
      AND resolved_at IS NOT NULL
      AND approval_reason_code = 'cycle_count_variance'
      AND rejection_reason_code IS NULL
      AND rejection_reason_explanation IS NULL
      AND next_recount_task_id IS NULL
    )
    OR (
      status = 'rejected'
      AND resolved_by_user_id IS NOT NULL
      AND resolved_at IS NOT NULL
      AND approval_reason_code IS NULL
      AND self_approval_badge IS NULL
      AND self_approval_reason_code IS NULL
      AND self_approval_explanation IS NULL
      AND rejection_reason_code IS NOT NULL
      AND next_recount_task_id IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_discrepancy_adjustments_pending_per_bin
  ON discrepancy_adjustments (warehouse_id, bin_id)
  WHERE status = 'pending_review';

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustments_warehouse_status_created
  ON discrepancy_adjustments (warehouse_id, status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustments_warehouse_bin
  ON discrepancy_adjustments (warehouse_id, bin_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustments_counted_by
  ON discrepancy_adjustments (counted_by_user_id);

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustments_resolved_by
  ON discrepancy_adjustments (resolved_by_user_id)
  WHERE resolved_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustments_default_quarantine_bin
  ON discrepancy_adjustments (warehouse_id, default_quarantine_bin_id)
  WHERE default_quarantine_bin_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustments_next_recount_task
  ON discrepancy_adjustments (warehouse_id, next_recount_task_id)
  WHERE next_recount_task_id IS NOT NULL;
