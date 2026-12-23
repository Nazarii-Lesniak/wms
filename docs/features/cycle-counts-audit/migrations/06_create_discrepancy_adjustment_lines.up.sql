CREATE TABLE IF NOT EXISTS discrepancy_adjustment_lines (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  discrepancy_adjustment_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  batch_id UUID,
  quality_status VARCHAR(16) NOT NULL,
  expected_quantity INTEGER NOT NULL,
  counted_quantity INTEGER NOT NULL,
  variance_quantity INTEGER NOT NULL,
  outcome_tag VARCHAR(24) NOT NULL,
  target_quarantine_bin_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_discrepancy_adjustment_lines_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_discrepancy_adjustment_lines_natural_key UNIQUE NULLS NOT DISTINCT (
    warehouse_id,
    discrepancy_adjustment_id,
    sku_id,
    batch_id,
    quality_status
  ),
  CONSTRAINT fk_discrepancy_adjustment_lines_warehouse_adjustment FOREIGN KEY (warehouse_id, discrepancy_adjustment_id)
    REFERENCES discrepancy_adjustments(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_discrepancy_adjustment_lines_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_discrepancy_adjustment_lines_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_discrepancy_adjustment_lines_warehouse_quarantine_bin FOREIGN KEY (warehouse_id, target_quarantine_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_discrepancy_adjustment_lines_quality_status CHECK (
    quality_status IN ('good', 'defect', 'quarantine')
  ),
  CONSTRAINT chk_discrepancy_adjustment_lines_quantities_non_negative CHECK (
    expected_quantity >= 0 AND counted_quantity >= 0
  ),
  CONSTRAINT chk_discrepancy_adjustment_lines_variance_math CHECK (
    variance_quantity = counted_quantity - expected_quantity
  ),
  CONSTRAINT chk_discrepancy_adjustment_lines_outcome_tag CHECK (
    (outcome_tag = 'matched' AND variance_quantity = 0)
    OR (outcome_tag = 'missing_in_full' AND expected_quantity > 0 AND counted_quantity = 0)
    OR (outcome_tag = 'shorted' AND counted_quantity > 0 AND counted_quantity < expected_quantity)
    OR (outcome_tag = 'surplus' AND counted_quantity > expected_quantity)
  )
);

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustment_lines_warehouse_adjustment
  ON discrepancy_adjustment_lines (warehouse_id, discrepancy_adjustment_id);

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustment_lines_warehouse_sku
  ON discrepancy_adjustment_lines (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustment_lines_warehouse_batch
  ON discrepancy_adjustment_lines (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_discrepancy_adjustment_lines_quarantine_bin
  ON discrepancy_adjustment_lines (warehouse_id, target_quarantine_bin_id)
  WHERE target_quarantine_bin_id IS NOT NULL;
