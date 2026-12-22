CREATE TABLE IF NOT EXISTS outbound_discrepancies (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  outbound_order_id UUID NOT NULL,
  outbound_order_line_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  batch_id UUID,
  source_packing_bin_id UUID NOT NULL,
  discrepancy_kind VARCHAR(16) NOT NULL,
  quantity INTEGER NOT NULL,
  reason_code VARCHAR(32) NOT NULL,
  reason_explanation TEXT,
  reported_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolution_status VARCHAR(24) NOT NULL DEFAULT 'open',
  target_quarantine_bin_id UUID,
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  resolved_at TIMESTAMPTZ,
  resolution_reason_code VARCHAR(32),
  resolution_reason_explanation TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_outbound_discrepancies_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_outbound_discrepancies_warehouse_order FOREIGN KEY (warehouse_id, outbound_order_id)
    REFERENCES outbound_orders(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_discrepancies_warehouse_line FOREIGN KEY (warehouse_id, outbound_order_line_id)
    REFERENCES outbound_order_lines(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_discrepancies_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_discrepancies_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_discrepancies_warehouse_source_bin FOREIGN KEY (warehouse_id, source_packing_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_discrepancies_warehouse_quarantine_bin FOREIGN KEY (warehouse_id, target_quarantine_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_outbound_discrepancies_kind CHECK (
    discrepancy_kind IN ('shortage', 'damaged')
  ),
  CONSTRAINT chk_outbound_discrepancies_quantity_positive CHECK (quantity > 0),
  CONSTRAINT chk_outbound_discrepancies_reason_code CHECK (
    reason_code IN (
      'missing_units',
      'damaged_during_picking',
      'wrong_sku_or_batch',
      'packaging_damaged',
      'other'
    )
  ),
  CONSTRAINT chk_outbound_discrepancies_other_explanation CHECK (
    reason_code <> 'other'
    OR (reason_explanation IS NOT NULL AND char_length(btrim(reason_explanation)) >= 1)
  ),
  CONSTRAINT chk_outbound_discrepancies_resolution_status CHECK (
    resolution_status IN ('open', 'resolved_short_ship', 'resolved_cancelled')
  ),
  CONSTRAINT chk_outbound_discrepancies_quarantine_bin_kind CHECK (
    target_quarantine_bin_id IS NULL OR discrepancy_kind = 'damaged'
  ),
  CONSTRAINT chk_outbound_discrepancies_resolution_reason_code CHECK (
    resolution_reason_code IS NULL OR resolution_reason_code IN (
      'bin_unfrozen_resumed',
      'batch_hold_lifted',
      'replenished_reallocated',
      'approved_short_ship',
      'cancelled_by_supervisor',
      'other'
    )
  ),
  CONSTRAINT chk_outbound_discrepancies_resolution_other_explanation CHECK (
    resolution_reason_code <> 'other'
    OR (resolution_reason_explanation IS NOT NULL AND char_length(btrim(resolution_reason_explanation)) >= 1)
  ),
  CONSTRAINT chk_outbound_discrepancies_resolved_fields CHECK (
    (resolution_status = 'open' AND resolved_by_user_id IS NULL AND resolved_at IS NULL)
    OR (
      resolution_status <> 'open'
      AND resolved_by_user_id IS NOT NULL
      AND resolved_at IS NOT NULL
      AND resolution_reason_code IS NOT NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_warehouse_order_status
  ON outbound_discrepancies (warehouse_id, outbound_order_id, resolution_status);

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_warehouse_open
  ON outbound_discrepancies (warehouse_id, resolution_status, discrepancy_kind)
  WHERE resolution_status = 'open';

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_warehouse_line
  ON outbound_discrepancies (warehouse_id, outbound_order_line_id);

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_warehouse_sku
  ON outbound_discrepancies (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_warehouse_batch
  ON outbound_discrepancies (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_warehouse_source_bin
  ON outbound_discrepancies (warehouse_id, source_packing_bin_id);

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_warehouse_quarantine_bin
  ON outbound_discrepancies (warehouse_id, target_quarantine_bin_id)
  WHERE target_quarantine_bin_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_reported_by
  ON outbound_discrepancies (reported_by_user_id);

CREATE INDEX IF NOT EXISTS idx_outbound_discrepancies_resolved_by
  ON outbound_discrepancies (resolved_by_user_id)
  WHERE resolved_by_user_id IS NOT NULL;
