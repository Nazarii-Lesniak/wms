CREATE TABLE IF NOT EXISTS asn_lines (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  asn_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  sku_packaging_id UUID,
  expected_quantity INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_asn_lines_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_asn_lines_warehouse_asn_sku UNIQUE (warehouse_id, asn_id, sku_id),
  CONSTRAINT fk_asn_lines_warehouse_asn FOREIGN KEY (warehouse_id, asn_id)
    REFERENCES asns(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_asn_lines_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_asn_lines_warehouse_sku_packaging FOREIGN KEY (warehouse_id, sku_packaging_id)
    REFERENCES sku_packaging(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_asn_lines_expected_quantity_positive CHECK (expected_quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_asn_lines_warehouse_asn
  ON asn_lines (warehouse_id, asn_id);

CREATE INDEX IF NOT EXISTS idx_asn_lines_warehouse_sku
  ON asn_lines (warehouse_id, sku_id);

CREATE INDEX IF NOT EXISTS idx_asn_lines_warehouse_sku_packaging
  ON asn_lines (warehouse_id, sku_packaging_id)
  WHERE sku_packaging_id IS NOT NULL;
