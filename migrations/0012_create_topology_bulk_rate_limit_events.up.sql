CREATE TABLE IF NOT EXISTS topology_bulk_rate_limit_events (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_topology_bulk_rate_limit_events_user_attempted
  ON topology_bulk_rate_limit_events (user_id, attempted_at DESC);
