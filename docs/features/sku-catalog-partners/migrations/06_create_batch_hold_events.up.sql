CREATE TABLE IF NOT EXISTS batch_hold_events (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(16) NOT NULL,
  reason_code VARCHAR(48) NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_batch_hold_events_warehouse_batch FOREIGN KEY (warehouse_id, batch_id)
    REFERENCES batches(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_batch_hold_events_action CHECK (action IN ('hold', 'release')),
  CONSTRAINT chk_batch_hold_events_action_reason CHECK (
    (action = 'hold' AND reason_code IN (
      'quality_contamination_hold',
      'supplier_recall',
      'damaged_compromised_lot',
      'expired_near_expiry_hold',
      'other'
    ))
    OR
    (action = 'release' AND reason_code IN (
      'issue_resolved_cleared',
      'reinspection_passed',
      'hold_placed_in_error',
      'other'
    ))
  ),
  CONSTRAINT chk_batch_hold_events_note_length CHECK (
    note IS NULL OR char_length(btrim(note)) <= 500
  ),
  CONSTRAINT chk_batch_hold_events_other_note_required CHECK (
    reason_code <> 'other' OR (note IS NOT NULL AND char_length(btrim(note)) BETWEEN 1 AND 500)
  )
);

CREATE INDEX IF NOT EXISTS idx_batch_hold_events_warehouse_batch_created
  ON batch_hold_events (warehouse_id, batch_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_batch_hold_events_actor_user_id
  ON batch_hold_events (actor_user_id)
  WHERE actor_user_id IS NOT NULL;
