CREATE TABLE IF NOT EXISTS sku_categories (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sku_categories_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT chk_sku_categories_name_trimmed_length CHECK (
    char_length(name) BETWEEN 1 AND 80 AND name = btrim(name)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sku_categories_warehouse_name_lower
  ON sku_categories (warehouse_id, lower(name));
