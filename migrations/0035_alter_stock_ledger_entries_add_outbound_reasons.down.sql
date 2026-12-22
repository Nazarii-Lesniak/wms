DELETE FROM stock_ledger_entries
WHERE reason_code IN (
  'outbound_shortage_write_off',
  'outbound_damaged_quarantine',
  'outbound_hold_quarantine',
  'outbound_pick_reclaim',
  'outbound_cart_handoff',
  'outbound_putback_override'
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
