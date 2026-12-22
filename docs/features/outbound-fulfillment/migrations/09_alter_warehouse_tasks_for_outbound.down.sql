DROP INDEX IF EXISTS idx_warehouse_tasks_warehouse_bound_pending_worker;
DROP INDEX IF EXISTS idx_warehouse_tasks_warehouse_outbound_order;
DROP INDEX IF EXISTS idx_warehouse_tasks_warehouse_queue_vip;
DROP INDEX IF EXISTS uq_warehouse_tasks_open_blind_recount_per_bin;

DELETE FROM warehouse_tasks
WHERE task_type IN ('pick', 'putback', 'blind_recount')
   OR status = 'bound_pending';

ALTER TABLE warehouse_tasks
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_needs_target_bin_shape,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_bound_pending_putback,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_in_progress_assignee,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_quantity_positive,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_type_columns,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_source_origin_ref,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_status,
  DROP CONSTRAINT IF EXISTS chk_warehouse_tasks_task_type,
  DROP CONSTRAINT IF EXISTS fk_warehouse_tasks_warehouse_outbound_order;

ALTER TABLE warehouse_tasks
  ALTER COLUMN source_bin_id SET NOT NULL,
  ALTER COLUMN sku_id SET NOT NULL,
  ALTER COLUMN quantity SET NOT NULL;

ALTER TABLE warehouse_tasks
  DROP COLUMN IF EXISTS is_vip,
  DROP COLUMN IF EXISTS outbound_order_id;

ALTER TABLE warehouse_tasks
  ADD CONSTRAINT chk_warehouse_tasks_task_type CHECK (task_type IN ('putaway')),
  ADD CONSTRAINT chk_warehouse_tasks_status CHECK (
    status IN ('open', 'in_progress', 'completed', 'cancelled')
  ),
  ADD CONSTRAINT chk_warehouse_tasks_source_origin_ref CHECK (
    (
      source_origin = 'inbound_receipt'
      AND source_receipt_batch_id IS NOT NULL
      AND source_disposition_id IS NULL
    )
    OR (
      source_origin = 'quarantine_release'
      AND source_disposition_id IS NOT NULL
      AND source_receipt_batch_id IS NULL
    )
  ),
  ADD CONSTRAINT chk_warehouse_tasks_quantity_positive CHECK (quantity > 0),
  ADD CONSTRAINT chk_warehouse_tasks_in_progress_assignee CHECK (
    status <> 'in_progress' OR assigned_to_user_id IS NOT NULL
  ),
  ADD CONSTRAINT chk_warehouse_tasks_needs_target_bin_shape CHECK (
    (needs_target_bin = TRUE AND target_bin_id IS NULL)
    OR (
      needs_target_bin = FALSE
      AND (status IN ('completed', 'cancelled') OR target_bin_id IS NOT NULL)
    )
  );
