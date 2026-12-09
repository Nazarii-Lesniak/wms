CREATE TABLE IF NOT EXISTS bins (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  zone_id UUID NOT NULL,
  aisle VARCHAR(4) NOT NULL,
  rack VARCHAR(4) NOT NULL,
  tier SMALLINT NOT NULL,
  slot VARCHAR(4) NOT NULL,
  canonical_address VARCHAR(32) NOT NULL,
  tier_level SMALLINT NOT NULL,
  storage_mode VARCHAR(16) NOT NULL DEFAULT 'dynamic',
  pick_sequence INTEGER,
  max_weight_kg NUMERIC(10, 2),
  max_length_cm NUMERIC(8, 2),
  max_width_cm NUMERIC(8, 2),
  max_height_cm NUMERIC(8, 2),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_frozen BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_bins_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_bins_warehouse_canonical_address UNIQUE (warehouse_id, canonical_address),
  CONSTRAINT fk_bins_warehouse_zone FOREIGN KEY (warehouse_id, zone_id)
    REFERENCES zones(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_bins_aisle_format CHECK (aisle ~ '^[A-Z0-9]{1,4}$'),
  CONSTRAINT chk_bins_rack_format CHECK (rack ~ '^[A-Z0-9]{1,4}$'),
  CONSTRAINT chk_bins_tier_range CHECK (tier BETWEEN 1 AND 99),
  CONSTRAINT chk_bins_slot_format CHECK (slot ~ '^[A-Z0-9]{1,4}$'),
  CONSTRAINT chk_bins_canonical_address_format CHECK (
    canonical_address ~ '^[A-Z0-9]{2,8}-[A-Z0-9]{1,4}-[A-Z0-9]{1,4}-[1-9][0-9]?-[A-Z0-9]{1,4}$'
  ),
  CONSTRAINT chk_bins_tier_level_matches_tier CHECK (
    tier_level BETWEEN 1 AND 99 AND tier_level = tier
  ),
  CONSTRAINT chk_bins_storage_mode CHECK (storage_mode IN ('static', 'dynamic')),
  CONSTRAINT chk_bins_pick_sequence_positive CHECK (
    pick_sequence IS NULL OR pick_sequence >= 1
  ),
  CONSTRAINT chk_bins_max_weight_kg_positive CHECK (
    max_weight_kg IS NULL OR max_weight_kg > 0
  ),
  CONSTRAINT chk_bins_max_length_cm_positive CHECK (
    max_length_cm IS NULL OR max_length_cm > 0
  ),
  CONSTRAINT chk_bins_max_width_cm_positive CHECK (
    max_width_cm IS NULL OR max_width_cm > 0
  ),
  CONSTRAINT chk_bins_max_height_cm_positive CHECK (
    max_height_cm IS NULL OR max_height_cm > 0
  ),
  CONSTRAINT chk_bins_inactive_not_frozen CHECK (is_active OR NOT is_frozen)
);

CREATE INDEX IF NOT EXISTS idx_bins_warehouse_zone_id
  ON bins (warehouse_id, zone_id);

CREATE INDEX IF NOT EXISTS idx_bins_warehouse_active_frozen
  ON bins (warehouse_id, is_active, is_frozen);

CREATE INDEX IF NOT EXISTS idx_bins_warehouse_pick_sequence_address
  ON bins (warehouse_id, pick_sequence, canonical_address);
