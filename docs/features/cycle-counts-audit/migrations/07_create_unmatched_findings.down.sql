DROP INDEX IF EXISTS idx_unmatched_findings_quarantine_bin;
DROP INDEX IF EXISTS idx_unmatched_findings_relinked_by;
DROP INDEX IF EXISTS idx_unmatched_findings_warehouse_linked_batch;
DROP INDEX IF EXISTS idx_unmatched_findings_warehouse_linked_sku;
DROP INDEX IF EXISTS idx_unmatched_findings_warehouse_adjustment;

DROP TABLE IF EXISTS unmatched_findings;
