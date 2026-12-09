CREATE TABLE IF NOT EXISTS zones (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  code VARCHAR(8) NOT NULL,
  display_name VARCHAR(80) NOT NULL,
  zone_type VARCHAR(16) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_zones_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_zones_warehouse_code UNIQUE (warehouse_id, code),
  CONSTRAINT chk_zones_code_format CHECK (code ~ '^[A-Z0-9]{2,8}$'),
  CONSTRAINT chk_zones_display_name_trimmed_length CHECK (
    char_length(btrim(display_name)) BETWEEN 1 AND 80
  ),
  CONSTRAINT chk_zones_zone_type CHECK (
    zone_type IN ('receiving', 'storage', 'quarantine', 'packing', 'expedition')
  )
);
