CREATE TABLE IF NOT EXISTS asns (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  asn_number VARCHAR(40) NOT NULL,
  partner_id UUID NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft',
  expected_arrival_date DATE,
  notes TEXT,
  discrepancy_reason_code VARCHAR(32),
  discrepancy_reason_explanation TEXT,
  closure_reason_code VARCHAR(32),
  closure_reason_explanation TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  released_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  released_at TIMESTAMPTZ,
  receiving_started_at TIMESTAMPTZ,
  receiving_finished_at TIMESTAMPTZ,
  closed_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  closed_at TIMESTAMPTZ,
  cancelled_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_asns_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_asns_warehouse_asn_number UNIQUE (warehouse_id, asn_number),
  CONSTRAINT fk_asns_warehouse_partner FOREIGN KEY (warehouse_id, partner_id)
    REFERENCES partners(warehouse_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_asns_asn_number_format CHECK (asn_number ~ '^[A-Z0-9_-]{1,40}$'),
  CONSTRAINT chk_asns_status CHECK (
    status IN ('draft', 'expected', 'in_receiving', 'received', 'discrepancy', 'closed', 'cancelled')
  ),
  CONSTRAINT chk_asns_notes_length CHECK (
    notes IS NULL OR char_length(notes) <= 1000
  ),
  CONSTRAINT chk_asns_discrepancy_reason_code CHECK (
    discrepancy_reason_code IS NULL OR discrepancy_reason_code IN (
      'supplier_shortage',
      'supplier_surplus',
      'damaged_in_transit',
      'quality_hold',
      'other'
    )
  ),
  CONSTRAINT chk_asns_discrepancy_other_explanation CHECK (
    discrepancy_reason_code <> 'other'
    OR (discrepancy_reason_explanation IS NOT NULL AND char_length(btrim(discrepancy_reason_explanation)) >= 1)
  ),
  CONSTRAINT chk_asns_closure_reason_code CHECK (
    closure_reason_code IS NULL OR closure_reason_code IN (
      'approved_shortage',
      'approved_surplus',
      'approved_quarantine_variance',
      'supplier_claim_opened',
      'other'
    )
  ),
  CONSTRAINT chk_asns_closure_other_explanation CHECK (
    closure_reason_code <> 'other'
    OR (closure_reason_explanation IS NOT NULL AND char_length(btrim(closure_reason_explanation)) >= 1)
  )
);

CREATE INDEX IF NOT EXISTS idx_asns_warehouse_status_created
  ON asns (warehouse_id, status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_asns_warehouse_partner
  ON asns (warehouse_id, partner_id);

CREATE INDEX IF NOT EXISTS idx_asns_created_by
  ON asns (created_by_user_id);

CREATE INDEX IF NOT EXISTS idx_asns_released_by
  ON asns (released_by_user_id)
  WHERE released_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_asns_closed_by
  ON asns (closed_by_user_id)
  WHERE closed_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_asns_cancelled_by
  ON asns (cancelled_by_user_id)
  WHERE cancelled_by_user_id IS NOT NULL;
