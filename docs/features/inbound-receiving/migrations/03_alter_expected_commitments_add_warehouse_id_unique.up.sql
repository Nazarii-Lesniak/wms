ALTER TABLE expected_commitments
  DROP CONSTRAINT IF EXISTS uq_expected_commitments_warehouse_id_id;

ALTER TABLE expected_commitments
  ADD CONSTRAINT uq_expected_commitments_warehouse_id_id UNIQUE (warehouse_id, id);
