CREATE TABLE IF NOT EXISTS quarantine_dispositions (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  quarantine_bin_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  batch_id UUID,
  source_quality_status VARCHAR(16) NOT NULL,
  action VARCHAR(32) NOT NULL,
  quantity INTEGER NOT NULL,
  reason_code VARCHAR(32) NOT NULL,
  reason_explanation TEXT,
  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_quarantine_dispositions_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_quarantine_dispositions_warehouse_bin FOREIGN KEY (warehouse_id, quarantine_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_quarantine_dispositions_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_quarantine_dispositions_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_quarantine_dispositions_source_quality_status CHECK (
    source_quality_status IN ('defect', 'quarantine')
  ),
  CONSTRAINT chk_quarantine_dispositions_action CHECK (
    action IN ('release_to_good', 'write_off_scrap', 'return_to_supplier')
  ),
  CONSTRAINT chk_quarantine_dispositions_quantity_positive CHECK (quantity > 0),
  CONSTRAINT chk_quarantine_dispositions_reason_code CHECK (
    reason_code IN (
      'qa_passed',
      'repackaged_ok',
      'damaged_beyond_repair',
      'expired_stock',
      'supplier_rma_approved',
      'other'
    )
  ),
  CONSTRAINT chk_quarantine_dispositions_other_explanation_required CHECK (
    reason_code <> 'other'
    OR (reason_explanation IS NOT NULL AND char_length(btrim(reason_explanation)) >= 1)
  )
);

CREATE INDEX IF NOT EXISTS idx_quarantine_dispositions_warehouse_created
  ON quarantine_dispositions (warehouse_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_quarantine_dispositions_warehouse_bin
  ON quarantine_dispositions (warehouse_id, quarantine_bin_id);

CREATE INDEX IF NOT EXISTS idx_quarantine_dispositions_warehouse_sku
  ON quarantine_dispositions (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_quarantine_dispositions_warehouse_batch
  ON quarantine_dispositions (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_quarantine_dispositions_actor_user
  ON quarantine_dispositions (actor_user_id);
