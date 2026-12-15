CREATE TABLE IF NOT EXISTS inventory_write_rate_limit_events (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_write_rate_limit_events_warehouse_user_attempted
  ON inventory_write_rate_limit_events (warehouse_id, user_id, attempted_at DESC);
