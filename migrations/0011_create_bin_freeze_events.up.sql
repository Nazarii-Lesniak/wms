CREATE TABLE IF NOT EXISTS bin_freeze_events (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  bin_id UUID NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(16) NOT NULL,
  reason_code VARCHAR(48) NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_bin_freeze_events_warehouse_bin FOREIGN KEY (warehouse_id, bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_bin_freeze_events_action CHECK (action IN ('freeze', 'unblock')),
  CONSTRAINT chk_bin_freeze_events_action_reason CHECK (
    (action = 'freeze' AND reason_code IN (
      'damaged_rack_safety_hazard',
      'quality_contamination_hold',
      'inventory_discrepancy_cycle_count',
      'blocked_access_maintenance',
      'short_pick_discrepancy',
      'other'
    ))
    OR
    (action = 'unblock' AND reason_code IN (
      'issue_resolved_repaired',
      'count_audit_verified',
      'freeze_placed_in_error',
      'other'
    ))
  ),
  CONSTRAINT chk_bin_freeze_events_note_length CHECK (
    note IS NULL OR char_length(btrim(note)) <= 500
  ),
  CONSTRAINT chk_bin_freeze_events_other_note_required CHECK (
    reason_code <> 'other' OR (note IS NOT NULL AND char_length(btrim(note)) BETWEEN 1 AND 500)
  )
);

CREATE INDEX IF NOT EXISTS idx_bin_freeze_events_warehouse_bin_created
  ON bin_freeze_events (warehouse_id, bin_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_bin_freeze_events_actor_user_id
  ON bin_freeze_events (actor_user_id)
  WHERE actor_user_id IS NOT NULL;
