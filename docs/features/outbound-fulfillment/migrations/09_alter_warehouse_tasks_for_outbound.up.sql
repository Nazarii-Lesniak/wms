ALTER TABLE warehouse_tasks
  ADD COLUMN IF NOT EXISTS outbound_order_id UUID,
  ADD COLUMN IF NOT EXISTS is_vip BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE warehouse_tasks
  ALTER COLUMN source_bin_id DROP NOT NULL,
  ALTER COLUMN sku_id DROP NOT NULL,
  ALTER COLUMN quantity DROP NOT NULL;

ALTER TABLE warehouse_tasks
  DROP CONSTRAINT IF EXISTS fk_warehouse_tasks_warehouse_outbound_order,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_task_type,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_status,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_source_origin_ref,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_type_columns,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_quantity_positive,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_in_progress_assignee,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_bound_pending_putback,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_needs_target_bin_shape;

ALTER TABLE warehouse_tasks
  ADD CONSTRAINT fk_warehouse_tasks_warehouse_outbound_order FOREIGN KEY (warehouse_id, outbound_order_id)
    REFERENCES outbound_orders(warehouse_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT chk_warehouse_tasks_task_type CHECK (
    task_type IN ('putaway', 'pick', 'putback', 'blind_recount')
  ),
  ADD CONSTRAINT chk_warehouse_tasks_status CHECK (
    status IN ('open', 'in_progress', 'bound_pending', 'completed', 'cancelled')
  ),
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
  ADD CONSTRAINT chk_warehouse_tasks_type_columns CHECK (
    (
      task_type = 'putaway'
      AND source_bin_id IS NOT NULL
      AND sku_id IS NOT NULL
      AND quantity IS NOT NULL
      AND quantity > 0
    )
    OR (
      task_type = 'putback'
      AND sku_id IS NOT NULL
      AND quantity IS NOT NULL
      AND quantity > 0
      AND (
        (source_origin = 'outbound_cancel_staging' AND source_bin_id IS NOT NULL)
        OR (source_origin = 'outbound_cancel_cart' AND source_bin_id IS NULL)
      )
    )
    OR (
      task_type = 'pick'
      AND outbound_order_id IS NOT NULL
      AND source_bin_id IS NULL
      AND target_bin_id IS NULL
      AND sku_id IS NULL
      AND batch_id IS NULL
      AND quantity IS NULL
      AND needs_target_bin = FALSE
    )
    OR (
      task_type = 'blind_recount'
      AND source_bin_id IS NOT NULL
      AND target_bin_id IS NULL
      AND sku_id IS NULL
      AND batch_id IS NULL
      AND quantity IS NULL
      AND needs_target_bin = FALSE
    )
  ),
  ADD CONSTRAINT chk_warehouse_tasks_quantity_positive CHECK (
    quantity IS NULL OR quantity > 0
  ),
  ADD CONSTRAINT chk_warehouse_tasks_in_progress_assignee CHECK (
    status NOT IN ('in_progress', 'bound_pending') OR assigned_to_user_id IS NOT NULL
  ),
  ADD CONSTRAINT chk_warehouse_tasks_bound_pending_putback CHECK (
    status <> 'bound_pending'
    OR (task_type = 'putback' AND source_origin = 'outbound_cancel_cart')
  ),
  ADD CONSTRAINT chk_warehouse_tasks_needs_target_bin_shape CHECK (
    task_type NOT IN ('putaway', 'putback')
    OR (
      (needs_target_bin = TRUE AND target_bin_id IS NULL)
      OR (
        needs_target_bin = FALSE
        AND (status IN ('completed', 'cancelled') OR target_bin_id IS NOT NULL)
      )
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouse_tasks_open_blind_recount_per_bin
  ON warehouse_tasks (warehouse_id, source_bin_id)
  WHERE task_type = 'blind_recount' AND status IN ('open', 'in_progress');

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_queue_vip
  ON warehouse_tasks (warehouse_id, status, is_vip DESC, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_outbound_order
  ON warehouse_tasks (warehouse_id, outbound_order_id, task_type, status)
  WHERE outbound_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_bound_pending_worker
  ON warehouse_tasks (warehouse_id, assigned_to_user_id, created_at ASC, id ASC)
  WHERE status = 'bound_pending';
