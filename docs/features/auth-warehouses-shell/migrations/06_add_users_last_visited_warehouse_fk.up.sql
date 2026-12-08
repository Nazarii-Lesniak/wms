DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_users_last_visited_warehouse'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT fk_users_last_visited_warehouse
      FOREIGN KEY (last_visited_warehouse_id)
      REFERENCES warehouses(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_users_last_visited_warehouse_id
  ON users (last_visited_warehouse_id)
  WHERE last_visited_warehouse_id IS NOT NULL;
