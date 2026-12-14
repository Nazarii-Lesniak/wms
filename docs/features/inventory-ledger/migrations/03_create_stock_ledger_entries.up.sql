CREATE TABLE IF NOT EXISTS stock_ledger_entries (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  sku_id UUID NOT NULL,
  batch_id UUID,
  quality_status VARCHAR(16) NOT NULL,
  quantity INTEGER NOT NULL,
  from_location_type VARCHAR(24) NOT NULL,
  from_location_id UUID,
  to_location_type VARCHAR(24) NOT NULL,
  to_location_id UUID,
  movement_kind VARCHAR(32) NOT NULL,
  reason_code VARCHAR(32),
  reason_explanation TEXT,
  putaway_rule_id UUID,
  operation_reference VARCHAR(120),
  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_stock_ledger_entries_warehouse_sku FOREIGN KEY (warehouse_id, sku_id)
    REFERENCES skus(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_stock_ledger_entries_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_stock_ledger_entries_warehouse_putaway_rule FOREIGN KEY (warehouse_id, putaway_rule_id)
    REFERENCES putaway_rules(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_stock_ledger_entries_quality_status CHECK (
    quality_status IN ('good', 'defect', 'quarantine')
  ),
  CONSTRAINT chk_stock_ledger_entries_quantity_positive CHECK (quantity > 0),
  CONSTRAINT chk_stock_ledger_entries_from_location_type CHECK (
    from_location_type IN ('bin', 'cart_user', 'external_supplier', 'shipped', 'lost_and_found')
  ),
  CONSTRAINT chk_stock_ledger_entries_to_location_type CHECK (
    to_location_type IN ('bin', 'cart_user', 'external_supplier', 'shipped', 'lost_and_found')
  ),
  CONSTRAINT chk_stock_ledger_entries_from_location_id CHECK (
    (from_location_type IN ('bin', 'cart_user') AND from_location_id IS NOT NULL)
    OR (from_location_type NOT IN ('bin', 'cart_user') AND from_location_id IS NULL)
  ),
  CONSTRAINT chk_stock_ledger_entries_to_location_id CHECK (
    (to_location_type IN ('bin', 'cart_user') AND to_location_id IS NOT NULL)
    OR (to_location_type NOT IN ('bin', 'cart_user') AND to_location_id IS NULL)
  ),
  CONSTRAINT chk_stock_ledger_entries_distinct_endpoints CHECK (
    NOT (from_location_type = to_location_type AND from_location_id IS NOT DISTINCT FROM to_location_id)
  ),
  CONSTRAINT chk_stock_ledger_entries_movement_kind CHECK (
    movement_kind IN ('manual_move', 'adjustment', 'receipt', 'pick', 'putback', 'dispatch')
  ),
  CONSTRAINT chk_stock_ledger_entries_reason_code CHECK (
    reason_code IS NULL OR reason_code IN (
      'opening_balance',
      'found_stock',
      'damage_write_off',
      'missing_write_off',
      'cycle_count_variance',
      'other'
    )
  ),
  CONSTRAINT chk_stock_ledger_entries_adjustment_reason_required CHECK (
    movement_kind <> 'adjustment' OR reason_code IS NOT NULL
  ),
  CONSTRAINT chk_stock_ledger_entries_other_explanation_required CHECK (
    reason_code <> 'other' OR (reason_explanation IS NOT NULL AND char_length(btrim(reason_explanation)) >= 1)
  )
);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_warehouse_created_id
  ON stock_ledger_entries (warehouse_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_warehouse_sku_created
  ON stock_ledger_entries (warehouse_id, sku_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_warehouse_from_location
  ON stock_ledger_entries (warehouse_id, from_location_type, from_location_id, created_at DESC)
  WHERE from_location_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_warehouse_to_location
  ON stock_ledger_entries (warehouse_id, to_location_type, to_location_id, created_at DESC)
  WHERE to_location_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_warehouse_putaway_rule
  ON stock_ledger_entries (warehouse_id, putaway_rule_id)
  WHERE putaway_rule_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_warehouse_batch
  ON stock_ledger_entries (warehouse_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_actor_user
  ON stock_ledger_entries (actor_user_id);
