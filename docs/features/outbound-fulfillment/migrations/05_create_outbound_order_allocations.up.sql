CREATE TABLE IF NOT EXISTS outbound_order_allocations (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  outbound_order_id UUID NOT NULL,
  outbound_order_line_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  batch_id UUID,
  stage VARCHAR(24) NOT NULL,
  location_type VARCHAR(24) NOT NULL,
  location_id UUID NOT NULL,
  quantity INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_outbound_order_allocations_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_outbound_order_allocations_warehouse_order FOREIGN KEY (warehouse_id, outbound_order_id)
    REFERENCES outbound_orders(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_order_allocations_warehouse_line FOREIGN KEY (warehouse_id, outbound_order_line_id)
    REFERENCES outbound_order_lines(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_order_allocations_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_order_allocations_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_outbound_order_allocations_stage CHECK (
    stage IN (
      'allocated_storage',
      'in_cart',
      'staged_packing',
      'staged_expedition',
      'putback_pending',
      'shipped',
      'quarantined',
      'written_off',
      'released'
    )
  ),
  CONSTRAINT chk_outbound_order_allocations_location_type CHECK (
    location_type IN ('bin', 'cart_user')
  ),
  CONSTRAINT chk_outbound_order_allocations_stage_location_type CHECK (
    (stage = 'in_cart' AND location_type = 'cart_user')
    OR (stage IN ('allocated_storage', 'staged_packing', 'staged_expedition') AND location_type = 'bin')
    OR (stage IN ('putback_pending', 'shipped', 'quarantined', 'written_off', 'released') AND location_type IN ('bin', 'cart_user'))
  ),
  CONSTRAINT chk_outbound_order_allocations_quantity_positive CHECK (quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_outbound_order_allocations_warehouse_order_stage
  ON outbound_order_allocations (warehouse_id, outbound_order_id, stage);

CREATE INDEX IF NOT EXISTS idx_outbound_order_allocations_warehouse_line
  ON outbound_order_allocations (warehouse_id, outbound_order_line_id);

CREATE INDEX IF NOT EXISTS idx_outbound_order_allocations_warehouse_location_active
  ON outbound_order_allocations (warehouse_id, location_type, location_id, stage, created_at ASC, id ASC)
  WHERE stage IN (
    'allocated_storage',
    'in_cart',
    'staged_packing',
    'staged_expedition',
    'putback_pending'
  );

CREATE INDEX IF NOT EXISTS idx_outbound_order_allocations_warehouse_sku
  ON outbound_order_allocations (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_outbound_order_allocations_warehouse_batch
  ON outbound_order_allocations (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;
