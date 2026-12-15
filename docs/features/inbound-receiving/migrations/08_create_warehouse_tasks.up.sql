CREATE TABLE IF NOT EXISTS warehouse_tasks (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  task_type VARCHAR(24) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  needs_target_bin BOOLEAN NOT NULL DEFAULT FALSE,
  source_origin VARCHAR(32) NOT NULL,
  source_receipt_batch_id UUID,
  source_disposition_id UUID,
  source_bin_id UUID NOT NULL,
  target_bin_id UUID,
  expected_commitment_id UUID,
  sku_id UUID NOT NULL,
  batch_id UUID,
  quality_status VARCHAR(16) NOT NULL DEFAULT 'good',
  quantity INTEGER NOT NULL,
  assigned_to_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  claimed_at TIMESTAMPTZ,
  picked_up_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  override_reason_code VARCHAR(32),
  override_reason_explanation TEXT,
  last_reclaimed_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  last_reclaimed_at TIMESTAMPTZ,
  last_reclaim_reason_code VARCHAR(32),
  last_reclaim_reason_explanation TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_warehouse_tasks_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_warehouse_tasks_warehouse_source_receipt_batch FOREIGN KEY (warehouse_id, source_receipt_batch_id)
    REFERENCES inbound_receipt_batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_warehouse_tasks_warehouse_source_disposition FOREIGN KEY (warehouse_id, source_disposition_id)
    REFERENCES quarantine_dispositions(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_warehouse_tasks_warehouse_source_bin FOREIGN KEY (warehouse_id, source_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_warehouse_tasks_warehouse_target_bin FOREIGN KEY (warehouse_id, target_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_warehouse_tasks_warehouse_expected_commitment FOREIGN KEY (warehouse_id, expected_commitment_id)
    REFERENCES expected_commitments(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_warehouse_tasks_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_warehouse_tasks_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_warehouse_tasks_task_type CHECK (task_type IN ('putaway')),
  CONSTRAINT chk_warehouse_tasks_status CHECK (
    status IN ('open', 'in_progress', 'completed', 'cancelled')
  ),
  CONSTRAINT chk_warehouse_tasks_source_origin_ref CHECK (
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
  CONSTRAINT chk_warehouse_tasks_quality_status CHECK (quality_status IN ('good')),
  CONSTRAINT chk_warehouse_tasks_quantity_positive CHECK (quantity > 0),
  CONSTRAINT chk_warehouse_tasks_in_progress_assignee CHECK (
    status <> 'in_progress' OR assigned_to_user_id IS NOT NULL
  ),
  CONSTRAINT chk_warehouse_tasks_open_unassigned CHECK (
    status <> 'open' OR (assigned_to_user_id IS NULL AND picked_up_at IS NULL)
  ),
  CONSTRAINT chk_warehouse_tasks_needs_target_bin_shape CHECK (
    (needs_target_bin = TRUE AND target_bin_id IS NULL)
    OR (
      needs_target_bin = FALSE
      AND (status IN ('completed', 'cancelled') OR target_bin_id IS NOT NULL)
    )
  ),
  CONSTRAINT chk_warehouse_tasks_override_reason_code CHECK (
    override_reason_code IS NULL OR override_reason_code IN (
      'bin_physically_full',
      'bin_obstructed',
      'damaged_rack',
      'closer_slot',
      'other'
    )
  ),
  CONSTRAINT chk_warehouse_tasks_override_other_explanation CHECK (
    override_reason_code <> 'other'
    OR (override_reason_explanation IS NOT NULL AND char_length(btrim(override_reason_explanation)) >= 1)
  ),
  CONSTRAINT chk_warehouse_tasks_reclaim_reason_code CHECK (
    last_reclaim_reason_code IS NULL OR last_reclaim_reason_code IN (
      'worker_off_shift',
      'lost_device',
      'role_changed',
      'stalled_cart',
      'other'
    )
  ),
  CONSTRAINT chk_warehouse_tasks_reclaim_other_explanation CHECK (
    last_reclaim_reason_code <> 'other'
    OR (last_reclaim_reason_explanation IS NOT NULL AND char_length(btrim(last_reclaim_reason_explanation)) >= 1)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouse_tasks_single_active_per_worker
  ON warehouse_tasks (warehouse_id, assigned_to_user_id)
  WHERE status = 'in_progress';

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_status_created
  ON warehouse_tasks (warehouse_id, status, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_source_bin
  ON warehouse_tasks (warehouse_id, source_bin_id, status);

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_target_bin
  ON warehouse_tasks (warehouse_id, target_bin_id, status)
  WHERE target_bin_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_expected_commitment
  ON warehouse_tasks (warehouse_id, expected_commitment_id)
  WHERE expected_commitment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_sku
  ON warehouse_tasks (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_batch
  ON warehouse_tasks (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_source_receipt_batch
  ON warehouse_tasks (warehouse_id, source_receipt_batch_id)
  WHERE source_receipt_batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_source_disposition
  ON warehouse_tasks (warehouse_id, source_disposition_id)
  WHERE source_disposition_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_assigned_to_user
  ON warehouse_tasks (assigned_to_user_id)
  WHERE assigned_to_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_last_reclaimed_by
  ON warehouse_tasks (last_reclaimed_by_user_id)
  WHERE last_reclaimed_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_created_by
  ON warehouse_tasks (created_by_user_id);
