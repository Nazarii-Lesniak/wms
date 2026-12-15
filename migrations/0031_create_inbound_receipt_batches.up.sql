CREATE TABLE IF NOT EXISTS inbound_receipt_batches (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  asn_id UUID NOT NULL,
  asn_line_id UUID NOT NULL,
  idempotency_key UUID NOT NULL,
  sku_id UUID NOT NULL,
  sku_packaging_id UUID,
  batch_id UUID,
  quality_status VARCHAR(16) NOT NULL,
  auto_quarantined_reason VARCHAR(32),
  target_bin_id UUID NOT NULL,
  quantity INTEGER NOT NULL,
  reason_code VARCHAR(32),
  reason_explanation TEXT,
  received_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_inbound_receipt_batches_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_inbound_receipt_batches_warehouse_idempotency_key UNIQUE (warehouse_id, idempotency_key),
  CONSTRAINT fk_inbound_receipt_batches_warehouse_asn FOREIGN KEY (warehouse_id, asn_id)
    REFERENCES asns(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_inbound_receipt_batches_warehouse_asn_line FOREIGN KEY (warehouse_id, asn_line_id)
    REFERENCES asn_lines(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_inbound_receipt_batches_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_inbound_receipt_batches_warehouse_sku_packaging FOREIGN KEY (warehouse_id, sku_packaging_id)
    REFERENCES sku_packaging(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_inbound_receipt_batches_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_inbound_receipt_batches_warehouse_target_bin FOREIGN KEY (warehouse_id, target_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_inbound_receipt_batches_quality_status CHECK (
    quality_status IN ('good', 'defect', 'quarantine')
  ),
  CONSTRAINT chk_inbound_receipt_batches_auto_quarantined_reason CHECK (
    auto_quarantined_reason IS NULL
    OR (
      quality_status = 'quarantine'
      AND auto_quarantined_reason IN ('expired_batch', 'batch_hold')
    )
  ),
  CONSTRAINT chk_inbound_receipt_batches_quantity_positive CHECK (quantity > 0),
  CONSTRAINT chk_inbound_receipt_batches_reason_code CHECK (
    reason_code IS NULL OR reason_code IN (
      'damaged_in_transit',
      'expired_on_arrival',
      'batch_hold_on_arrival',
      'quality_defect',
      'packaging_damaged',
      'other'
    )
  ),
  CONSTRAINT chk_inbound_receipt_batches_exception_reason_required CHECK (
    quality_status = 'good' OR reason_code IS NOT NULL
  ),
  CONSTRAINT chk_inbound_receipt_batches_other_explanation_required CHECK (
    reason_code <> 'other'
    OR (reason_explanation IS NOT NULL AND char_length(btrim(reason_explanation)) >= 1)
  )
);

CREATE INDEX IF NOT EXISTS idx_inbound_receipt_batches_warehouse_asn_created
  ON inbound_receipt_batches (warehouse_id, asn_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_inbound_receipt_batches_warehouse_asn_line
  ON inbound_receipt_batches (warehouse_id, asn_line_id);

CREATE INDEX IF NOT EXISTS idx_inbound_receipt_batches_warehouse_sku
  ON inbound_receipt_batches (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_inbound_receipt_batches_warehouse_sku_packaging
  ON inbound_receipt_batches (warehouse_id, sku_packaging_id)
  WHERE sku_packaging_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inbound_receipt_batches_warehouse_batch
  ON inbound_receipt_batches (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inbound_receipt_batches_warehouse_target_bin
  ON inbound_receipt_batches (warehouse_id, target_bin_id);

CREATE INDEX IF NOT EXISTS idx_inbound_receipt_batches_received_by
  ON inbound_receipt_batches (received_by_user_id);
