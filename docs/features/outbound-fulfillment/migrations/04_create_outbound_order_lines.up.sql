CREATE TABLE IF NOT EXISTS outbound_order_lines (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  outbound_order_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  sku_packaging_id UUID,
  requested_quantity INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_outbound_order_lines_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_outbound_order_lines_warehouse_order_sku UNIQUE (warehouse_id, outbound_order_id, sku_id),
  CONSTRAINT fk_outbound_order_lines_warehouse_order FOREIGN KEY (warehouse_id, outbound_order_id)
    REFERENCES outbound_orders(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_outbound_order_lines_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_order_lines_warehouse_sku_packaging FOREIGN KEY (warehouse_id, sku_packaging_id)
    REFERENCES sku_packaging(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_outbound_order_lines_requested_quantity_positive CHECK (requested_quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_outbound_order_lines_warehouse_order
  ON outbound_order_lines (warehouse_id, outbound_order_id);

CREATE INDEX IF NOT EXISTS idx_outbound_order_lines_warehouse_sku
  ON outbound_order_lines (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_outbound_order_lines_warehouse_sku_packaging
  ON outbound_order_lines (warehouse_id, sku_packaging_id)
  WHERE sku_packaging_id IS NOT NULL;
