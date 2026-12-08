ALTER TABLE warehouse_memberships
  ADD COLUMN role_clamped_notice_pending BOOLEAN NOT NULL DEFAULT FALSE;
