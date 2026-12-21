CREATE TABLE IF NOT EXISTS outbound_shipping_parcel_items (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  parcel_id UUID NOT NULL,
  outbound_order_line_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  batch_id UUID,
  quantity INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_outbound_shipping_parcel_items_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_outbound_shipping_parcel_items_parcel_line_batch UNIQUE NULLS NOT DISTINCT (
    warehouse_id,
    parcel_id,
    outbound_order_line_id,
    batch_id
  ),
  CONSTRAINT fk_outbound_shipping_parcel_items_warehouse_parcel FOREIGN KEY (warehouse_id, parcel_id)
    REFERENCES outbound_shipping_parcels(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_outbound_shipping_parcel_items_warehouse_line FOREIGN KEY (warehouse_id, outbound_order_line_id)
    REFERENCES outbound_order_lines(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_shipping_parcel_items_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_shipping_parcel_items_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_outbound_shipping_parcel_items_quantity_positive CHECK (quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_outbound_shipping_parcel_items_warehouse_parcel
  ON outbound_shipping_parcel_items (warehouse_id, parcel_id);

CREATE INDEX IF NOT EXISTS idx_outbound_shipping_parcel_items_warehouse_line
  ON outbound_shipping_parcel_items (warehouse_id, outbound_order_line_id);

CREATE INDEX IF NOT EXISTS idx_outbound_shipping_parcel_items_warehouse_sku
  ON outbound_shipping_parcel_items (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_outbound_shipping_parcel_items_warehouse_batch
  ON outbound_shipping_parcel_items (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;
