DROP INDEX IF EXISTS uq_warehouses_one_sandbox_per_owner;

ALTER TABLE warehouses
  DROP CONSTRAINT IF EXISTS chk_warehouses_sandbox_seeded_at;

ALTER TABLE warehouses
  DROP COLUMN IF EXISTS sandbox_seeded_at;
