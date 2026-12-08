CREATE TABLE IF NOT EXISTS warehouse_memberships (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  granted_roles TEXT[] NOT NULL,
  active_role VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_warehouse_memberships_warehouse_user UNIQUE (warehouse_id, user_id),
  CONSTRAINT chk_warehouse_memberships_granted_non_empty CHECK (cardinality(granted_roles) >= 1),
  CONSTRAINT chk_warehouse_memberships_granted_valid CHECK (
    granted_roles <@ ARRAY[
      'system_administrator',
      'warehouse_manager',
      'wms_operator',
      'receiver',
      'picker',
      'checker',
      'packer',
      'loader',
      'inventory_auditor'
    ]::TEXT[]
  ),
  CONSTRAINT chk_warehouse_memberships_active_valid CHECK (
    active_role = ANY(ARRAY[
      'system_administrator',
      'warehouse_manager',
      'wms_operator',
      'receiver',
      'picker',
      'checker',
      'packer',
      'loader',
      'inventory_auditor'
    ]::TEXT[])
  ),
  CONSTRAINT chk_warehouse_memberships_active_within_grants CHECK (
    is_owner OR active_role = ANY(granted_roles)
  )
);

CREATE INDEX IF NOT EXISTS idx_warehouse_memberships_user_id
  ON warehouse_memberships (user_id, created_at);
