CREATE INDEX IF NOT EXISTS idx_stock_ledger_entries_warehouse_movement_created
  ON stock_ledger_entries (warehouse_id, movement_kind, created_at DESC, sku_id);

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse_type_status_completed
  ON warehouse_tasks (warehouse_id, task_type, status, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_bin_freeze_holds_warehouse_origin_placed
  ON bin_freeze_holds (warehouse_id, hold_origin, placed_at DESC);

CREATE INDEX IF NOT EXISTS idx_outbound_orders_warehouse_shipped_at
  ON outbound_orders (warehouse_id, shipped_at DESC)
  WHERE status = 'shipped' AND shipped_at IS NOT NULL;
