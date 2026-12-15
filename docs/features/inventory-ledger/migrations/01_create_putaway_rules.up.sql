CREATE TABLE IF NOT EXISTS putaway_rules (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  rule_kind VARCHAR(16) NOT NULL,
  static_bin_id UUID,
  sku_id UUID,
  sku_category_id UUID,
  target_zone_id UUID,
  min_tier_level SMALLINT,
  max_tier_level SMALLINT,
  allow_mixed_sku BOOLEAN NOT NULL DEFAULT TRUE,
  allow_mixed_batch BOOLEAN NOT NULL DEFAULT TRUE,
  priority_rank INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_putaway_rules_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_putaway_rules_warehouse_static_bin FOREIGN KEY (warehouse_id, static_bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_putaway_rules_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_putaway_rules_warehouse_sku_category FOREIGN KEY (warehouse_id, sku_category_id)
    REFERENCES sku_categories(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_putaway_rules_warehouse_target_zone FOREIGN KEY (warehouse_id, target_zone_id)
    REFERENCES zones(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_putaway_rules_rule_kind CHECK (rule_kind IN ('static_bin', 'dynamic')),
  CONSTRAINT chk_putaway_rules_priority_positive CHECK (priority_rank > 0),
  CONSTRAINT chk_putaway_rules_min_tier_range CHECK (
    min_tier_level IS NULL OR min_tier_level BETWEEN 1 AND 99
  ),
  CONSTRAINT chk_putaway_rules_max_tier_range CHECK (
    max_tier_level IS NULL OR max_tier_level BETWEEN 1 AND 99
  ),
  CONSTRAINT chk_putaway_rules_tier_bounds CHECK (
    min_tier_level IS NULL OR max_tier_level IS NULL OR min_tier_level <= max_tier_level
  ),
  CONSTRAINT chk_putaway_rules_static_bin_shape CHECK (
    rule_kind <> 'static_bin' OR (
      static_bin_id IS NOT NULL
      AND sku_id IS NOT NULL
      AND sku_category_id IS NULL
      AND target_zone_id IS NULL
      AND min_tier_level IS NULL
      AND max_tier_level IS NULL
    )
  ),
  CONSTRAINT chk_putaway_rules_dynamic_shape CHECK (
    rule_kind <> 'dynamic' OR (
      static_bin_id IS NULL
      AND (sku_id IS NOT NULL OR sku_category_id IS NOT NULL)
      AND (
        target_zone_id IS NOT NULL
        OR min_tier_level IS NOT NULL
        OR max_tier_level IS NOT NULL
        OR allow_mixed_sku = FALSE
        OR allow_mixed_batch = FALSE
      )
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_putaway_rules_active_static_bin
  ON putaway_rules (warehouse_id, static_bin_id)
  WHERE rule_kind = 'static_bin' AND is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_putaway_rules_warehouse_static_lookup
  ON putaway_rules (warehouse_id, sku_id, is_active, priority_rank)
  WHERE rule_kind = 'static_bin';

CREATE INDEX IF NOT EXISTS idx_putaway_rules_warehouse_dynamic_lookup
  ON putaway_rules (warehouse_id, is_active, priority_rank, created_at)
  WHERE rule_kind = 'dynamic';

CREATE INDEX IF NOT EXISTS idx_putaway_rules_warehouse_sku_category
  ON putaway_rules (warehouse_id, sku_category_id)
  WHERE sku_category_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_putaway_rules_warehouse_target_zone
  ON putaway_rules (warehouse_id, target_zone_id)
  WHERE target_zone_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_putaway_rules_warehouse_static_bin
  ON putaway_rules (warehouse_id, static_bin_id)
  WHERE static_bin_id IS NOT NULL;
