CREATE TABLE IF NOT EXISTS stock_quants (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  location_type VARCHAR(24) NOT NULL,
  location_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  batch_id UUID,
  quality_status VARCHAR(16) NOT NULL,
  quantity_on_hand INTEGER NOT NULL DEFAULT 0,
  quantity_allocated INTEGER NOT NULL DEFAULT 0,
  quantity_expected INTEGER NOT NULL DEFAULT 0,
  earliest_receipt_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_stock_quants_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_stock_quants_natural_key UNIQUE NULLS NOT DISTINCT (
    warehouse_id,
    location_type,
    location_id,
    sku_id,
    batch_id,
    quality_status
  ),
  CONSTRAINT fk_stock_quants_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_stock_quants_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_stock_quants_location_type CHECK (location_type IN ('bin', 'cart_user')),
  CONSTRAINT chk_stock_quants_quality_status CHECK (quality_status IN ('good', 'defect', 'quarantine')),
  CONSTRAINT chk_stock_quants_quantity_on_hand_non_negative CHECK (quantity_on_hand >= 0),
  CONSTRAINT chk_stock_quants_quantity_allocated_non_negative CHECK (quantity_allocated >= 0),
  CONSTRAINT chk_stock_quants_quantity_expected_non_negative CHECK (quantity_expected >= 0),
  CONSTRAINT chk_stock_quants_allocated_within_on_hand CHECK (quantity_allocated <= quantity_on_hand),
  CONSTRAINT chk_stock_quants_cart_user_no_allocated_expected CHECK (
    location_type <> 'cart_user' OR (quantity_allocated = 0 AND quantity_expected = 0)
  ),
  CONSTRAINT chk_stock_quants_earliest_receipt_lineage CHECK (
    (quantity_on_hand = 0 AND earliest_receipt_at IS NULL)
    OR (quantity_on_hand > 0 AND earliest_receipt_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_stock_quants_warehouse_sku_fefo
  ON stock_quants (warehouse_id, sku_id, quality_status, location_type)
  WHERE quantity_on_hand > quantity_allocated;

CREATE INDEX IF NOT EXISTS idx_stock_quants_warehouse_location
  ON stock_quants (warehouse_id, location_type, location_id);

CREATE INDEX IF NOT EXISTS idx_stock_quants_warehouse_batch
  ON stock_quants (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;
