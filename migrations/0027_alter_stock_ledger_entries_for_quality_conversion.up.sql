ALTER TABLE stock_ledger_entries
  ADD COLUMN IF NOT EXISTS source_quality_status VARCHAR(16);

ALTER TABLE stock_ledger_entries
  DROP CONSTRAINT IF EXISTS chk_stock_ledger_entries_movement_kind;

ALTER TABLE stock_ledger_entries
  ADD CONSTRAINT chk_stock_ledger_entries_movement_kind CHECK (
    movement_kind IN (
      'manual_move',
      'adjustment',
      'receipt',
      'pick',
      'putback',
      'dispatch',
      'quality_conversion'
    )
  );

ALTER TABLE stock_ledger_entries
  DROP CONSTRAINT IF EXISTS chk_stock_ledger_entries_distinct_endpoints;

ALTER TABLE stock_ledger_entries
  ADD CONSTRAINT chk_stock_ledger_entries_distinct_endpoints CHECK (
    (
      movement_kind = 'quality_conversion'
      AND from_location_type = 'bin'
      AND to_location_type = 'bin'
      AND from_location_id IS NOT NULL
      AND from_location_id = to_location_id
    )
    OR (
      movement_kind <> 'quality_conversion'
      AND NOT (
        from_location_type = to_location_type
        AND from_location_id IS NOT DISTINCT FROM to_location_id
      )
    )
  );

ALTER TABLE stock_ledger_entries
  DROP CONSTRAINT IF EXISTS chk_stock_ledger_entries_source_quality_status;

ALTER TABLE stock_ledger_entries
  ADD CONSTRAINT chk_stock_ledger_entries_source_quality_status CHECK (
    (
      movement_kind = 'quality_conversion'
      AND source_quality_status IN ('defect', 'quarantine')
      AND quality_status = 'good'
    )
    OR (
      movement_kind <> 'quality_conversion'
      AND source_quality_status IS NULL
    )
  );

ALTER TABLE stock_ledger_entries
  DROP CONSTRAINT IF EXISTS chk_stock_ledger_entries_reason_code;

ALTER TABLE stock_ledger_entries
  ADD CONSTRAINT chk_stock_ledger_entries_reason_code CHECK (
    reason_code IS NULL OR reason_code IN (
      'opening_balance',
      'found_stock',
      'damage_write_off',
      'missing_write_off',
      'cycle_count_variance',
      'quarantine_release_to_good',
      'quarantine_scrap',
      'quarantine_return_to_supplier',
      'putaway_reclaim',
      'putaway_override',
      'other'
    )
  );
