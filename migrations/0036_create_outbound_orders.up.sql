CREATE TABLE IF NOT EXISTS outbound_orders (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  order_number VARCHAR(40) NOT NULL,
  partner_id UUID NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'new',
  is_vip BOOLEAN NOT NULL DEFAULT FALSE,
  is_short_shipped BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  hold_kind VARCHAR(32),
  hold_reason_code VARCHAR(32),
  hold_reason_explanation TEXT,
  hold_set_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  hold_set_at TIMESTAMPTZ,
  hold_resolution_action VARCHAR(32),
  hold_resolution_reason_code VARCHAR(32),
  hold_resolution_explanation TEXT,
  hold_resolved_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  hold_resolved_at TIMESTAMPTZ,
  short_ship_reason_code VARCHAR(32),
  short_ship_reason_explanation TEXT,
  cancel_reason_code VARCHAR(32),
  cancel_reason_explanation TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  allocated_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  allocated_at TIMESTAMPTZ,
  picking_started_at TIMESTAMPTZ,
  picked_at TIMESTAMPTZ,
  checked_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  checked_at TIMESTAMPTZ,
  packed_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  packed_at TIMESTAMPTZ,
  shipped_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  shipped_at TIMESTAMPTZ,
  cancelled_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_outbound_orders_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_outbound_orders_warehouse_order_number UNIQUE (warehouse_id, order_number),
  CONSTRAINT fk_outbound_orders_warehouse_partner FOREIGN KEY (warehouse_id, partner_id)
    REFERENCES partners(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_outbound_orders_order_number_format CHECK (
    order_number ~ '^[A-Z0-9_-]{1,40}$'
  ),
  CONSTRAINT chk_outbound_orders_status CHECK (
    status IN (
      'new',
      'allocated',
      'in_picking',
      'picked',
      'checked',
      'packed',
      'shipped',
      'cancelled'
    )
  ),
  CONSTRAINT chk_outbound_orders_notes_length CHECK (
    notes IS NULL OR char_length(notes) <= 1000
  ),
  CONSTRAINT chk_outbound_orders_hold_kind CHECK (
    hold_kind IS NULL OR hold_kind IN (
      'checker_discrepancy',
      'soft_freeze',
      'batch_hold',
      'expired_batch'
    )
  ),
  CONSTRAINT chk_outbound_orders_hold_stage CHECK (
    hold_kind IS NULL OR status IN ('in_picking', 'picked', 'checked', 'packed')
  ),
  CONSTRAINT chk_outbound_orders_hold_reason_code CHECK (
    hold_reason_code IS NULL OR hold_reason_code IN (
      'missing_units',
      'damaged_during_picking',
      'wrong_sku_or_batch',
      'packaging_damaged',
      'bin_soft_frozen',
      'batch_on_hold',
      'batch_expired',
      'other'
    )
  ),
  CONSTRAINT chk_outbound_orders_hold_other_explanation CHECK (
    hold_reason_code <> 'other'
    OR (hold_reason_explanation IS NOT NULL AND char_length(btrim(hold_reason_explanation)) >= 1)
  ),
  CONSTRAINT chk_outbound_orders_hold_resolution_action CHECK (
    hold_resolution_action IS NULL OR hold_resolution_action IN (
      'reallocated_resumed',
      'approved_short_ship',
      'cancelled'
    )
  ),
  CONSTRAINT chk_outbound_orders_hold_resolution_reason_code CHECK (
    hold_resolution_reason_code IS NULL OR hold_resolution_reason_code IN (
      'bin_unfrozen_resumed',
      'batch_hold_lifted',
      'replenished_reallocated',
      'approved_short_ship',
      'cancelled_by_supervisor',
      'other'
    )
  ),
  CONSTRAINT chk_outbound_orders_hold_resolution_other_explanation CHECK (
    hold_resolution_reason_code <> 'other'
    OR (hold_resolution_explanation IS NOT NULL AND char_length(btrim(hold_resolution_explanation)) >= 1)
  ),
  CONSTRAINT chk_outbound_orders_short_ship_reason_code CHECK (
    short_ship_reason_code IS NULL OR short_ship_reason_code IN (
      'stock_not_found',
      'damaged_on_shelf',
      'expired_on_shelf',
      'batch_hold_blocked',
      'partial_stock_approved',
      'other'
    )
  ),
  CONSTRAINT chk_outbound_orders_short_ship_reason_required CHECK (
    is_short_shipped = FALSE OR short_ship_reason_code IS NOT NULL
  ),
  CONSTRAINT chk_outbound_orders_short_ship_other_explanation CHECK (
    short_ship_reason_code <> 'other'
    OR (short_ship_reason_explanation IS NOT NULL AND char_length(btrim(short_ship_reason_explanation)) >= 1)
  ),
  CONSTRAINT chk_outbound_orders_cancel_reason_code CHECK (
    cancel_reason_code IS NULL OR cancel_reason_code IN (
      'customer_cancelled',
      'out_of_stock_unresolvable',
      'damaged_or_expired_lot',
      'order_entry_error',
      'other'
    )
  ),
  CONSTRAINT chk_outbound_orders_cancel_other_explanation CHECK (
    cancel_reason_code <> 'other'
    OR (cancel_reason_explanation IS NOT NULL AND char_length(btrim(cancel_reason_explanation)) >= 1)
  )
);

CREATE INDEX IF NOT EXISTS idx_outbound_orders_warehouse_status_vip_created
  ON outbound_orders (warehouse_id, status, is_vip DESC, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_outbound_orders_warehouse_hold
  ON outbound_orders (warehouse_id, hold_kind, status)
  WHERE hold_kind IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_orders_warehouse_partner
  ON outbound_orders (warehouse_id, partner_id);

CREATE INDEX IF NOT EXISTS idx_outbound_orders_created_by
  ON outbound_orders (created_by_user_id);

CREATE INDEX IF NOT EXISTS idx_outbound_orders_allocated_by
  ON outbound_orders (allocated_by_user_id)
  WHERE allocated_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_orders_checked_by
  ON outbound_orders (checked_by_user_id)
  WHERE checked_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_orders_packed_by
  ON outbound_orders (packed_by_user_id)
  WHERE packed_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_orders_shipped_by
  ON outbound_orders (shipped_by_user_id)
  WHERE shipped_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_orders_cancelled_by
  ON outbound_orders (cancelled_by_user_id)
  WHERE cancelled_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_orders_hold_set_by
  ON outbound_orders (hold_set_by_user_id)
  WHERE hold_set_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_orders_hold_resolved_by
  ON outbound_orders (hold_resolved_by_user_id)
  WHERE hold_resolved_by_user_id IS NOT NULL;
