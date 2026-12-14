CREATE TABLE IF NOT EXISTS expected_commitments (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  bin_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  batch_id UUID,
  quality_status VARCHAR(16) NOT NULL,
  quantity INTEGER NOT NULL,
  putaway_rule_id UUID,
  source_reference VARCHAR(120) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  is_unplaced BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_expected_commitments_warehouse_bin FOREIGN KEY (warehouse_id, bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_expected_commitments_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_expected_commitments_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_expected_commitments_warehouse_putaway_rule FOREIGN KEY (warehouse_id, putaway_rule_id)
    REFERENCES putaway_rules(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_expected_commitments_quality_status CHECK (
    quality_status IN ('good', 'defect', 'quarantine')
  ),
  CONSTRAINT chk_expected_commitments_quantity_positive CHECK (quantity > 0),
  CONSTRAINT chk_expected_commitments_status CHECK (
    status IN ('active', 'consumed', 'released')
  ),
  CONSTRAINT chk_expected_commitments_unplaced_only_when_active CHECK (
    status = 'active' OR is_unplaced = FALSE
  )
);

CREATE INDEX IF NOT EXISTS idx_expected_commitments_warehouse_bin_active
  ON expected_commitments (warehouse_id, bin_id, status);

CREATE INDEX IF NOT EXISTS idx_expected_commitments_warehouse_sku_active
  ON expected_commitments (warehouse_id, sku_id, status);

CREATE INDEX IF NOT EXISTS idx_expected_commitments_warehouse_putaway_rule
  ON expected_commitments (warehouse_id, putaway_rule_id)
  WHERE putaway_rule_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expected_commitments_warehouse_batch
  ON expected_commitments (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expected_commitments_created_by
  ON expected_commitments (created_by_user_id);
