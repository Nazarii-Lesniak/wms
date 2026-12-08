CREATE TABLE IF NOT EXISTS auth_rate_limits (
  scope VARCHAR(32) NOT NULL,
  key_hash CHAR(64) NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (scope, key_hash, window_start),
  CONSTRAINT chk_auth_rate_limits_scope CHECK (
    scope IN ('sign_in_pair', 'sign_in_ip', 'sign_up_ip', 'direct_add_user')
  ),
  CONSTRAINT chk_auth_rate_limits_attempt_count CHECK (attempt_count >= 1),
  CONSTRAINT chk_auth_rate_limits_expires_after_window CHECK (expires_at > window_start)
);

CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_expires_at
  ON auth_rate_limits (expires_at);
