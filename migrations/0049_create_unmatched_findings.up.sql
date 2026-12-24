CREATE TABLE IF NOT EXISTS unmatched_findings (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  discrepancy_adjustment_id UUID NOT NULL,
  finding_kind VARCHAR(32) NOT NULL,
  scanned_sku_code VARCHAR(120),
  scanned_batch_code VARCHAR(120),
  quantity INTEGER NOT NULL,
  note TEXT,
  linked_sku_id UUID,
  linked_batch_id UUID,
  relinked_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  relinked_at TIMESTAMPTZ,
  target_quarantine_bin_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_unmatched_findings_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_unmatched_findings_warehouse_adjustment FOREIGN KEY (warehouse_id, discrepancy_adjustment_id)
    REFERENCES discrepancy_adjustments(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_unmatched_findings_warehouse_linked_sku FOREIGN KEY (warehouse_id, linked_sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_unmatched_findings_warehouse_linked_batch FOREIGN KEY (warehouse_id, linked_batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_unmatched_findings_warehouse_quarantine_bin FOREIGN KEY (warehouse_id, target_quarantine_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_unmatched_findings_kind CHECK (
    finding_kind IN (
      'defect_in_storage',
      'quarantine_in_storage',
      'unknown_batch',
      'inactive_or_unlisted_sku'
    )
  ),
  CONSTRAINT chk_unmatched_findings_scanned_sku_length CHECK (
    scanned_sku_code IS NULL OR char_length(btrim(scanned_sku_code)) BETWEEN 1 AND 120
  ),
  CONSTRAINT chk_unmatched_findings_scanned_batch_length CHECK (
    scanned_batch_code IS NULL OR char_length(btrim(scanned_batch_code)) BETWEEN 1 AND 120
  ),
  CONSTRAINT chk_unmatched_findings_sku_present CHECK (
    scanned_sku_code IS NOT NULL OR linked_sku_id IS NOT NULL
  ),
  CONSTRAINT chk_unmatched_findings_quantity_positive CHECK (quantity >= 1),
  CONSTRAINT chk_unmatched_findings_note_length CHECK (
    note IS NULL OR char_length(btrim(note)) <= 500
  ),
  CONSTRAINT chk_unmatched_findings_relink_pair CHECK (
    (relinked_by_user_id IS NULL AND relinked_at IS NULL)
    OR (relinked_by_user_id IS NOT NULL AND relinked_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_unmatched_findings_warehouse_adjustment
  ON unmatched_findings (warehouse_id, discrepancy_adjustment_id);

CREATE INDEX IF NOT EXISTS idx_unmatched_findings_warehouse_linked_sku
  ON unmatched_findings (warehouse_id, linked_sku_id)
  WHERE linked_sku_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_unmatched_findings_warehouse_linked_batch
  ON unmatched_findings (warehouse_id, linked_batch_id)
  WHERE linked_batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_unmatched_findings_relinked_by
  ON unmatched_findings (relinked_by_user_id)
  WHERE relinked_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_unmatched_findings_quarantine_bin
  ON unmatched_findings (warehouse_id, target_quarantine_bin_id)
  WHERE target_quarantine_bin_id IS NOT NULL;
