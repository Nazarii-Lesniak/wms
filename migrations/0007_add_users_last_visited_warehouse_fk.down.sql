DROP INDEX IF EXISTS idx_users_last_visited_warehouse_id;
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS fk_users_last_visited_warehouse;
