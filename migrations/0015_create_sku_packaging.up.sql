CREATE TABLE IF NOT EXISTS sku_packaging (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  sku_id UUID NOT NULL,
  tier_name VARCHAR(80) NOT NULL,
  base_uom_multiplier INTEGER NOT NULL,
  barcode VARCHAR(64),
  weight_kg NUMERIC(10, 2),
  length_cm NUMERIC(8, 2),
  width_cm NUMERIC(8, 2),
  height_cm NUMERIC(8, 2),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sku_packaging_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_sku_packaging_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_sku_packaging_tier_name_trimmed_length CHECK (
    char_length(tier_name) BETWEEN 1 AND 80 AND tier_name = btrim(tier_name)
  ),
  CONSTRAINT chk_sku_packaging_multiplier_min CHECK (base_uom_multiplier >= 2),
  CONSTRAINT chk_sku_packaging_barcode_format CHECK (
    barcode IS NULL OR (barcode ~ '^[!-~]{1,64}$' AND barcode = upper(barcode))
  ),
  CONSTRAINT chk_sku_packaging_weight_kg_positive CHECK (
    weight_kg IS NULL OR weight_kg > 0
  ),
  CONSTRAINT chk_sku_packaging_length_cm_positive CHECK (
    length_cm IS NULL OR length_cm > 0
  ),
  CONSTRAINT chk_sku_packaging_width_cm_positive CHECK (
    width_cm IS NULL OR width_cm > 0
  ),
  CONSTRAINT chk_sku_packaging_height_cm_positive CHECK (
    height_cm IS NULL OR height_cm > 0
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sku_packaging_sku_tier_name_lower
  ON sku_packaging (sku_id, lower(tier_name));

CREATE INDEX IF NOT EXISTS idx_sku_packaging_warehouse_sku_id
  ON sku_packaging (warehouse_id, sku_id);
