ALTER TABLE warehouse_tasks
  ADD COLUMN IF NOT EXISTS claim_token UUID,
  ADD COLUMN IF NOT EXISTS attempt_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS prior_auditor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE warehouse_tasks
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_source_origin_ref,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_reclaim_reason_code,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_attempt_number_positive,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_recount_rejection_attempt,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_in_progress_blind_recount_token;

ALTER TABLE warehouse_tasks
  ADD CONSTRAINT chk_warehouse_tasks_source_origin_ref CHECK (
    (
      task_type = 'putaway'
      AND source_origin = 'inbound_receipt'
      AND source_receipt_batch_id IS NOT NULL
      AND source_disposition_id IS NULL
      AND outbound_order_id IS NULL
    )
    OR (
      task_type = 'putaway'
      AND source_origin = 'quarantine_release'
      AND source_disposition_id IS NOT NULL
      AND source_receipt_batch_id IS NULL
      AND outbound_order_id IS NULL
    )
    OR (
      task_type = 'pick'
      AND source_origin = 'outbound_order'
      AND outbound_order_id IS NOT NULL
      AND source_receipt_batch_id IS NULL
      AND source_disposition_id IS NULL
    )
    OR (
      task_type = 'putback'
      AND source_origin IN ('outbound_cancel_cart', 'outbound_cancel_staging')
      AND outbound_order_id IS NOT NULL
      AND source_receipt_batch_id IS NULL
      AND source_disposition_id IS NULL
    )
    OR (
      task_type = 'blind_recount'
      AND source_origin IN ('short_pick_freeze', 'cycle_count_campaign', 'recount_rejection')
      AND source_bin_id IS NOT NULL
      AND source_receipt_batch_id IS NULL
      AND source_disposition_id IS NULL
    )
  ),
  ADD CONSTRAINT chk_warehouse_tasks_reclaim_reason_code CHECK (
    last_reclaim_reason_code IS NULL
    OR last_reclaim_reason_code IN (
      'worker_off_shift',
      'lost_device',
      'role_changed',
      'stalled_cart',
      'stalled_recount',
      'other'
    )
  ),
  ADD CONSTRAINT chk_warehouse_tasks_attempt_number_positive CHECK (
    attempt_number >= 1
  ),
  ADD CONSTRAINT chk_warehouse_tasks_recount_rejection_attempt CHECK (
    source_origin <> 'recount_rejection'
    OR (attempt_number >= 2 AND prior_auditor_user_id IS NOT NULL)
  ),
  ADD CONSTRAINT chk_warehouse_tasks_in_progress_blind_recount_token CHECK (
    task_type <> 'blind_recount'
    OR status <> 'in_progress'
    OR claim_token IS NOT NULL
  );

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_prior_auditor_user
  ON warehouse_tasks (prior_auditor_user_id)
  WHERE prior_auditor_user_id IS NOT NULL;
