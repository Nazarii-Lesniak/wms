CREATE TABLE IF NOT EXISTS upload_rate_limit_events (
  id UUID PRIMARY KEY,
  account_holder_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_upload_rate_limit_events_account_created
  ON upload_rate_limit_events (account_holder_id, created_at DESC);
