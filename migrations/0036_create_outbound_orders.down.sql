DROP INDEX IF EXISTS idx_outbound_orders_hold_resolved_by;
DROP INDEX IF EXISTS idx_outbound_orders_hold_set_by;
DROP INDEX IF EXISTS idx_outbound_orders_cancelled_by;
DROP INDEX IF EXISTS idx_outbound_orders_shipped_by;
DROP INDEX IF EXISTS idx_outbound_orders_packed_by;
DROP INDEX IF EXISTS idx_outbound_orders_checked_by;
DROP INDEX IF EXISTS idx_outbound_orders_allocated_by;
DROP INDEX IF EXISTS idx_outbound_orders_created_by;
DROP INDEX IF EXISTS idx_outbound_orders_warehouse_partner;
DROP INDEX IF EXISTS idx_outbound_orders_warehouse_hold;
DROP INDEX IF EXISTS idx_outbound_orders_warehouse_status_vip_created;

DROP TABLE IF EXISTS outbound_orders;
