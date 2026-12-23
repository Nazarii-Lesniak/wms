CREATE TABLE IF NOT EXISTS cycle_count_campaigns (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL,
  selection_mode VARCHAR(24) NOT NULL,
  is_sku_scoped BOOLEAN NOT NULL DEFAULT FALSE,
  target_zone_id UUID,
  target_aisle_from VARCHAR(4),
  target_aisle_to VARCHAR(4),
  target_sku_ids UUID[] NOT NULL DEFAULT '{}'::UUID[],
  status VARCHAR(24) NOT NULL DEFAULT 'in_progress',
  total_bins_count INTEGER NOT NULL,
  completed_bins_count INTEGER NOT NULL DEFAULT 0,
  cancelled_bins_count INTEGER NOT NULL DEFAULT 0,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cycle_count_campaigns_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_cycle_count_campaigns_warehouse_target_zone FOREIGN KEY (warehouse_id, target_zone_id)
    REFERENCES zones(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_cycle_count_campaigns_title_length CHECK (
    char_length(btrim(title)) BETWEEN 1 AND 120
  ),
  CONSTRAINT chk_cycle_count_campaigns_selection_mode CHECK (
    selection_mode IN ('bins', 'zone_range', 'sku_union')
  ),
  CONSTRAINT chk_cycle_count_campaigns_is_sku_scoped_matches CHECK (
    is_sku_scoped = (selection_mode = 'sku_union')
  ),
  CONSTRAINT chk_cycle_count_campaigns_aisle_from_format CHECK (
    target_aisle_from IS NULL OR target_aisle_from ~ '^[A-Z0-9]{1,4}$'
  ),
  CONSTRAINT chk_cycle_count_campaigns_aisle_to_format CHECK (
    target_aisle_to IS NULL OR target_aisle_to ~ '^[A-Z0-9]{1,4}$'
  ),
  CONSTRAINT chk_cycle_count_campaigns_selection_shape CHECK (
    (
      selection_mode = 'bins'
      AND target_zone_id IS NULL
      AND target_aisle_from IS NULL
      AND target_aisle_to IS NULL
      AND cardinality(target_sku_ids) = 0
    )
    OR (
      selection_mode = 'zone_range'
      AND target_zone_id IS NOT NULL
      AND cardinality(target_sku_ids) = 0
    )
    OR (
      selection_mode = 'sku_union'
      AND target_zone_id IS NULL
      AND target_aisle_from IS NULL
      AND target_aisle_to IS NULL
      AND cardinality(target_sku_ids) >= 1
    )
  ),
  CONSTRAINT chk_cycle_count_campaigns_status CHECK (
    status IN ('in_progress', 'completed', 'cancelled')
  ),
  CONSTRAINT chk_cycle_count_campaigns_bin_counts CHECK (
    total_bins_count BETWEEN 1 AND 100
    AND completed_bins_count >= 0
    AND cancelled_bins_count >= 0
    AND completed_bins_count + cancelled_bins_count <= total_bins_count
  ),
  CONSTRAINT chk_cycle_count_campaigns_status_timestamps CHECK (
    (status = 'in_progress' AND completed_at IS NULL AND cancelled_at IS NULL)
    OR (status = 'completed' AND completed_at IS NOT NULL AND cancelled_at IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND completed_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaigns_warehouse_status_created
  ON cycle_count_campaigns (warehouse_id, status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaigns_warehouse_target_zone
  ON cycle_count_campaigns (warehouse_id, target_zone_id)
  WHERE target_zone_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaigns_created_by
  ON cycle_count_campaigns (created_by_user_id);
