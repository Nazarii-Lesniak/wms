CREATE TABLE IF NOT EXISTS cycle_count_campaign_bins (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL,
  bin_id UUID NOT NULL,
  link_status VARCHAR(24) NOT NULL DEFAULT 'active',
  warehouse_task_id UUID,
  discrepancy_adjustment_id UUID,
  is_shared_link BOOLEAN NOT NULL DEFAULT FALSE,
  had_allocated_warning BOOLEAN NOT NULL DEFAULT FALSE,
  had_expected_warning BOOLEAN NOT NULL DEFAULT FALSE,
  settled_at TIMESTAMPTZ,
  cancelled_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cycle_count_campaign_bins_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_cycle_count_campaign_bins_campaign_bin UNIQUE (warehouse_id, campaign_id, bin_id),
  CONSTRAINT fk_cycle_count_campaign_bins_warehouse_campaign FOREIGN KEY (warehouse_id, campaign_id)
    REFERENCES cycle_count_campaigns(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_cycle_count_campaign_bins_warehouse_bin FOREIGN KEY (warehouse_id, bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_cycle_count_campaign_bins_warehouse_task FOREIGN KEY (warehouse_id, warehouse_task_id)
    REFERENCES warehouse_tasks(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_cycle_count_campaign_bins_warehouse_adjustment FOREIGN KEY (warehouse_id, discrepancy_adjustment_id)
    REFERENCES discrepancy_adjustments(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_cycle_count_campaign_bins_link_status CHECK (
    link_status IN ('active', 'completed', 'cancelled', 'detached')
  ),
  CONSTRAINT chk_cycle_count_campaign_bins_active_target CHECK (
    link_status <> 'active'
    OR warehouse_task_id IS NOT NULL
    OR discrepancy_adjustment_id IS NOT NULL
  ),
  CONSTRAINT chk_cycle_count_campaign_bins_status_timestamps CHECK (
    (link_status = 'active' AND settled_at IS NULL AND cancelled_by_user_id IS NULL AND cancelled_at IS NULL)
    OR (link_status = 'completed' AND settled_at IS NOT NULL AND cancelled_by_user_id IS NULL AND cancelled_at IS NULL)
    OR (link_status IN ('cancelled', 'detached') AND settled_at IS NULL AND cancelled_by_user_id IS NOT NULL AND cancelled_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaign_bins_warehouse_campaign_status
  ON cycle_count_campaign_bins (warehouse_id, campaign_id, link_status);

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaign_bins_warehouse_bin
  ON cycle_count_campaign_bins (warehouse_id, bin_id, link_status);

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaign_bins_warehouse_task
  ON cycle_count_campaign_bins (warehouse_id, warehouse_task_id)
  WHERE warehouse_task_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaign_bins_warehouse_adjustment
  ON cycle_count_campaign_bins (warehouse_id, discrepancy_adjustment_id)
  WHERE discrepancy_adjustment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cycle_count_campaign_bins_cancelled_by
  ON cycle_count_campaign_bins (cancelled_by_user_id)
  WHERE cancelled_by_user_id IS NOT NULL;
