DROP INDEX IF EXISTS idx_warehouse_tasks_prior_auditor_user;

DELETE FROM warehouse_tasks
WHERE task_type = 'blind_recount'
  AND source_origin IN ('cycle_count_campaign', 'recount_rejection');

UPDATE warehouse_tasks
SET
  last_reclaim_reason_code = 'other',
  last_reclaim_reason_explanation = COALESCE(
    NULLIF(btrim(last_reclaim_reason_explanation), ''),
    'Stalled recount reclaimed'
  )
WHERE last_reclaim_reason_code = 'stalled_recount';

ALTER TABLE warehouse_tasks
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_in_progress_blind_recount_token,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_recount_rejection_attempt,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_attempt_number_positive,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_reclaim_reason_code,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_source_origin_ref;

ALTER TABLE warehouse_tasks
  DROP COLUMN IF EXISTS prior_auditor_user_id,
  DROP COLUMN IF EXISTS attempt_number,
  DROP COLUMN IF EXISTS claim_token;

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
      AND source_origin = 'short_pick_freeze'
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
      'other'
    )
  );
