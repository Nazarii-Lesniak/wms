CREATE TABLE IF NOT EXISTS skus (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  category_id UUID,
  sku_code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  base_uom VARCHAR(16) NOT NULL,
  barcode VARCHAR(64),
  weight_kg NUMERIC(10, 2),
  length_cm NUMERIC(8, 2),
  width_cm NUMERIC(8, 2),
  height_cm NUMERIC(8, 2),
  track_batches BOOLEAN NOT NULL DEFAULT FALSE,
  requires_expiry BOOLEAN NOT NULL DEFAULT FALSE,
  thumbnail_key VARCHAR(255),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_skus_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_skus_warehouse_sku_code UNIQUE (warehouse_id, sku_code),
  CONSTRAINT fk_skus_warehouse_category FOREIGN KEY (warehouse_id, category_id)
    REFERENCES sku_categories(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_skus_sku_code_format CHECK (sku_code ~ '^[A-Z0-9_-]{1,40}$'),
  CONSTRAINT chk_skus_name_trimmed_length CHECK (
    char_length(btrim(name)) BETWEEN 1 AND 120
  ),
  CONSTRAINT chk_skus_description_length CHECK (
    description IS NULL OR char_length(btrim(description)) <= 1000
  ),
  CONSTRAINT chk_skus_base_uom CHECK (
    base_uom IN ('piece', 'gram', 'kilogram', 'milliliter', 'liter', 'centimeter', 'meter', 'pair', 'set')
  ),
  CONSTRAINT chk_skus_barcode_format CHECK (
    barcode IS NULL OR (barcode ~ '^[!-~]{1,64}$' AND barcode = upper(barcode))
  ),
  CONSTRAINT chk_skus_weight_kg_positive CHECK (
    weight_kg IS NULL OR weight_kg > 0
  ),
  CONSTRAINT chk_skus_length_cm_positive CHECK (
    length_cm IS NULL OR length_cm > 0
  ),
  CONSTRAINT chk_skus_width_cm_positive CHECK (
    width_cm IS NULL OR width_cm > 0
  ),
  CONSTRAINT chk_skus_height_cm_positive CHECK (
    height_cm IS NULL OR height_cm > 0
  ),
  CONSTRAINT chk_skus_expiry_requires_batch_tracking CHECK (
    NOT requires_expiry OR track_batches
  ),
  CONSTRAINT chk_skus_thumbnail_key_length CHECK (
    thumbnail_key IS NULL OR char_length(btrim(thumbnail_key)) BETWEEN 1 AND 255
  )
);

CREATE INDEX IF NOT EXISTS idx_skus_warehouse_active
  ON skus (warehouse_id, is_active, sku_code);

CREATE INDEX IF NOT EXISTS idx_skus_warehouse_category_id
  ON skus (warehouse_id, category_id)
  WHERE category_id IS NOT NULL;
