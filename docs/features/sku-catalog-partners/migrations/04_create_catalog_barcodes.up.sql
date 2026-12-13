CREATE TABLE IF NOT EXISTS catalog_barcodes (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  normalized_barcode VARCHAR(64) NOT NULL,
  sku_id UUID,
  sku_packaging_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_catalog_barcodes_warehouse_barcode UNIQUE (warehouse_id, normalized_barcode),
  CONSTRAINT fk_catalog_barcodes_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_catalog_barcodes_warehouse_packaging FOREIGN KEY (warehouse_id, sku_packaging_id)
    REFERENCES sku_packaging(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_catalog_barcodes_format CHECK (
    normalized_barcode ~ '^[!-~]{1,64}$' AND normalized_barcode = upper(normalized_barcode)
  ),
  CONSTRAINT chk_catalog_barcodes_exactly_one_target CHECK (
    (sku_id IS NOT NULL AND sku_packaging_id IS NULL)
    OR
    (sku_id IS NULL AND sku_packaging_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_barcodes_warehouse_sku_id
  ON catalog_barcodes (warehouse_id, sku_id)
  WHERE sku_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_barcodes_warehouse_packaging_id
  ON catalog_barcodes (warehouse_id, sku_packaging_id)
  WHERE sku_packaging_id IS NOT NULL;
