CREATE TABLE IF NOT EXISTS audit_balance_view_logs (
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (warehouse_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_audit_balance_view_logs_user_id
  ON audit_balance_view_logs (user_id);
