CREATE TABLE IF NOT EXISTS warehouse_invitations (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  token_hash CHAR(64) NOT NULL,
  granted_roles TEXT[] NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_warehouse_invitations_token_hash UNIQUE (token_hash),
  CONSTRAINT chk_warehouse_invitations_granted_non_empty CHECK (cardinality(granted_roles) >= 1),
  CONSTRAINT chk_warehouse_invitations_granted_valid CHECK (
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
  CONSTRAINT chk_warehouse_invitations_status CHECK (status IN ('pending', 'redeemed', 'revoked')),
  CONSTRAINT chk_warehouse_invitations_expires_after_created CHECK (expires_at > created_at),
  CONSTRAINT chk_warehouse_invitations_redeemed_timestamp CHECK (
    status <> 'redeemed' OR redeemed_at IS NOT NULL
  ),
  CONSTRAINT chk_warehouse_invitations_revoked_timestamp CHECK (
    status <> 'revoked' OR revoked_at IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_warehouse_invitations_warehouse_status_expires
  ON warehouse_invitations (warehouse_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_warehouse_invitations_created_by_user_id
  ON warehouse_invitations (created_by_user_id)
  WHERE created_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_warehouse_invitations_redeemed_by_user_id
  ON warehouse_invitations (redeemed_by_user_id)
  WHERE redeemed_by_user_id IS NOT NULL;
