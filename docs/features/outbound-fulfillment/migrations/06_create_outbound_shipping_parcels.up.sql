CREATE TABLE IF NOT EXISTS outbound_shipping_parcels (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  outbound_order_id UUID NOT NULL,
  parcel_sequence INTEGER NOT NULL,
  total_parcels INTEGER NOT NULL,
  parcel_barcode VARCHAR(64) NOT NULL,
  expedition_bin_id UUID NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  packed_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_outbound_shipping_parcels_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_outbound_shipping_parcels_warehouse_barcode UNIQUE (warehouse_id, parcel_barcode),
  CONSTRAINT uq_outbound_shipping_parcels_warehouse_order_seq UNIQUE (warehouse_id, outbound_order_id, parcel_sequence),
  CONSTRAINT fk_outbound_shipping_parcels_warehouse_order FOREIGN KEY (warehouse_id, outbound_order_id)
    REFERENCES outbound_orders(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_outbound_shipping_parcels_warehouse_expedition_bin FOREIGN KEY (warehouse_id, expedition_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_outbound_shipping_parcels_sequence_positive CHECK (parcel_sequence > 0),
  CONSTRAINT chk_outbound_shipping_parcels_total_bounds CHECK (
    total_parcels > 0 AND parcel_sequence <= total_parcels
  ),
  CONSTRAINT chk_outbound_shipping_parcels_barcode_format CHECK (
    parcel_barcode ~ '^[A-Z0-9_-]{1,64}$'
  ),
  CONSTRAINT chk_outbound_shipping_parcels_status CHECK (
    status IN ('active', 'shipped', 'voided')
  )
);

CREATE INDEX IF NOT EXISTS idx_outbound_shipping_parcels_warehouse_order
  ON outbound_shipping_parcels (warehouse_id, outbound_order_id, parcel_sequence ASC);

CREATE INDEX IF NOT EXISTS idx_outbound_shipping_parcels_warehouse_expedition_bin
  ON outbound_shipping_parcels (warehouse_id, expedition_bin_id, status);

CREATE INDEX IF NOT EXISTS idx_outbound_shipping_parcels_packed_by
  ON outbound_shipping_parcels (packed_by_user_id);
