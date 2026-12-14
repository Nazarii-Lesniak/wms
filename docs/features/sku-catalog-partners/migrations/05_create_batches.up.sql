CREATE TABLE IF NOT EXISTS batches (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  sku_id UUID NOT NULL,
  batch_number VARCHAR(64) NOT NULL,
  manufactured_date DATE,
  expiry_date DATE,
  is_held BOOLEAN NOT NULL DEFAULT FALSE,
  current_hold_reason_code VARCHAR(48),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_batches_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_batches_warehouse_sku_batch_number UNIQUE (warehouse_id, sku_id, batch_number),
  CONSTRAINT fk_batches_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_batches_batch_number_format CHECK (batch_number ~ '^[A-Z0-9._/-]{1,64}$'),
  CONSTRAINT chk_batches_expiry_not_before_manufactured CHECK (
    manufactured_date IS NULL OR expiry_date IS NULL OR expiry_date >= manufactured_date
  ),
  CONSTRAINT chk_batches_hold_state_consistency CHECK (
    (NOT is_held AND current_hold_reason_code IS NULL)
    OR
    (is_held AND current_hold_reason_code IN (
      'quality_contamination_hold',
      'supplier_recall',
      'damaged_compromised_lot',
      'expired_near_expiry_hold',
      'other'
    ))
  )
);

CREATE INDEX IF NOT EXISTS idx_batches_warehouse_expiry_date
  ON batches (warehouse_id, expiry_date ASC NULLS LAST, id ASC);

CREATE INDEX IF NOT EXISTS idx_batches_warehouse_held_sku
  ON batches (warehouse_id, is_held, sku_id);
