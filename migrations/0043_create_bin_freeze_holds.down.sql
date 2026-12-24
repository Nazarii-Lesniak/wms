UPDATE bin_freeze_events
SET reason_code = 'count_audit_verified'
WHERE action = 'unblock'
  AND reason_code = 'cycle_count_cancelled';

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
        'other'
      )
    )
  );

DROP INDEX IF EXISTS idx_bin_freeze_holds_released_by;
DROP INDEX IF EXISTS idx_bin_freeze_holds_placed_by;
DROP INDEX IF EXISTS idx_bin_freeze_holds_warehouse_bin_active;
DROP INDEX IF EXISTS uq_bin_freeze_holds_active_manual_per_bin;

DROP TABLE IF EXISTS bin_freeze_holds;
