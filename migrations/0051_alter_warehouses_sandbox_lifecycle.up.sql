ALTER TABLE warehouses
  ADD COLUMN IF NOT EXISTS sandbox_seeded_at TIMESTAMPTZ;

ALTER TABLE warehouses
  DROP CONSTRAINT IF EXISTS chk_warehouses_sandbox_seeded_at;

ALTER TABLE warehouses
  ADD CONSTRAINT chk_warehouses_sandbox_seeded_at CHECK (
    is_sandbox = TRUE OR sandbox_seeded_at IS NULL
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouses_one_sandbox_per_owner
  ON warehouses (owner_id)
  WHERE is_sandbox = TRUE;
