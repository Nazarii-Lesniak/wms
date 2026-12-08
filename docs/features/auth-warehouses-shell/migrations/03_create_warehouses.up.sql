CREATE TABLE IF NOT EXISTS warehouses (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name VARCHAR(80) NOT NULL,
  address VARCHAR(255),
  timezone VARCHAR(64) NOT NULL DEFAULT 'Europe/Kyiv',
  is_sandbox BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_warehouses_name_trimmed_length CHECK (char_length(btrim(name)) BETWEEN 2 AND 80)
);

CREATE INDEX IF NOT EXISTS idx_warehouses_owner_id
  ON warehouses (owner_id, is_sandbox);
