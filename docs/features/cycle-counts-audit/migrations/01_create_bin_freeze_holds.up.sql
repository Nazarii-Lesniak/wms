CREATE TABLE IF NOT EXISTS bin_freeze_holds (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  bin_id UUID NOT NULL,
  hold_origin VARCHAR(16) NOT NULL,
  reason_code VARCHAR(48) NOT NULL,
  note TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  placed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  released_at TIMESTAMPTZ,
  release_reason_code VARCHAR(48),
  release_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_bin_freeze_holds_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT fk_bin_freeze_holds_warehouse_bin FOREIGN KEY (warehouse_id, bin_id)
    REFERENCES bins(warehouse_id, id) ON DELETE CASCADE,
  CONSTRAINT chk_bin_freeze_holds_origin CHECK (
    hold_origin IN ('manual', 'short_pick', 'cycle_count')
  ),
  CONSTRAINT chk_bin_freeze_holds_reason_code CHECK (
    reason_code IN (
      'damaged_rack_safety_hazard',
      'quality_contamination_hold',
      'inventory_discrepancy_cycle_count',
      'blocked_access_maintenance',
      'short_pick_discrepancy',
      'other'
    )
  ),
  CONSTRAINT chk_bin_freeze_holds_note_length CHECK (
    note IS NULL OR char_length(btrim(note)) <= 500
  ),
  CONSTRAINT chk_bin_freeze_holds_other_note_required CHECK (
    reason_code <> 'other'
    OR (note IS NOT NULL AND char_length(btrim(note)) BETWEEN 1 AND 500)
  ),
  CONSTRAINT chk_bin_freeze_holds_release_reason_code CHECK (
    release_reason_code IS NULL
    OR release_reason_code IN (
      'issue_resolved_repaired',
      'count_audit_verified',
      'freeze_placed_in_error',
      'cycle_count_cancelled',
      'other'
    )
  ),
  CONSTRAINT chk_bin_freeze_holds_release_note_length CHECK (
    release_note IS NULL OR char_length(btrim(release_note)) <= 500
  ),
  CONSTRAINT chk_bin_freeze_holds_release_other_note_required CHECK (
    release_reason_code IS NULL
    OR release_reason_code <> 'other'
    OR (release_note IS NOT NULL AND char_length(btrim(release_note)) BETWEEN 1 AND 500)
  ),
  CONSTRAINT chk_bin_freeze_holds_active_state CHECK (
    (
      is_active = TRUE
      AND released_by_user_id IS NULL
      AND released_at IS NULL
      AND release_reason_code IS NULL
      AND release_note IS NULL
    )
    OR (
      is_active = FALSE
      AND released_at IS NOT NULL
      AND release_reason_code IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_bin_freeze_holds_active_manual_per_bin
  ON bin_freeze_holds (warehouse_id, bin_id)
  WHERE hold_origin = 'manual' AND is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_bin_freeze_holds_warehouse_bin_active
  ON bin_freeze_holds (warehouse_id, bin_id, is_active, hold_origin);

CREATE INDEX IF NOT EXISTS idx_bin_freeze_holds_placed_by
  ON bin_freeze_holds (placed_by_user_id)
  WHERE placed_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bin_freeze_holds_released_by
  ON bin_freeze_holds (released_by_user_id)
  WHERE released_by_user_id IS NOT NULL;

ALTER TABLE bin_freeze_events
  DROP CONSTRAINT IF EXISTS chk_bin_freeze_events_action_reason;

ALTER TABLE bin_freeze_events
  ADD CONSTRAINT chk_bin_freeze_events_action_reason CHECK (
    (
      action = 'freeze'
      AND reason_code IN (
        'damaged_rack_safety_hazard',
        'quality_contamination_hold',
        'inventory_discrepancy_cycle_count',
        'blocked_access_maintenance',
        'short_pick_discrepancy',
        'other'
      )
    )
    OR (
      action = 'unblock'
      AND reason_code IN (
        'issue_resolved_repaired',
        'count_audit_verified',
        'freeze_placed_in_error',
        'cycle_count_cancelled',
        'other'
      )
    )
  );

-- Idempotent backfill: seed one active hold per currently frozen bin (reuses bin.id UUIDv7)
INSERT INTO bin_freeze_holds (
  id,
  warehouse_id,
  bin_id,
  hold_origin,
  reason_code,
  note,
  is_active,
  placed_by_user_id,
  placed_at,
  created_at,
  updated_at
)
SELECT
  b.id,
  b.warehouse_id,
  b.id,
  CASE
    WHEN latest_event.reason_code = 'short_pick_discrepancy' THEN 'short_pick'
    WHEN latest_event.reason_code = 'inventory_discrepancy_cycle_count' THEN 'cycle_count'
    ELSE 'manual'
  END,
  COALESCE(latest_event.reason_code, 'damaged_rack_safety_hazard'),
  latest_event.note,
  TRUE,
  latest_event.actor_user_id,
  COALESCE(latest_event.created_at, b.updated_at),
  COALESCE(latest_event.created_at, b.updated_at),
  NOW()
FROM bins b
LEFT JOIN LATERAL (
  SELECT e.reason_code, e.note, e.actor_user_id, e.created_at
  FROM bin_freeze_events e
  WHERE e.warehouse_id = b.warehouse_id
    AND e.bin_id = b.id
    AND e.action = 'freeze'
  ORDER BY e.created_at DESC, e.id DESC
  LIMIT 1
) latest_event ON TRUE
WHERE b.is_frozen = TRUE
ON CONFLICT (id) DO NOTHING;
