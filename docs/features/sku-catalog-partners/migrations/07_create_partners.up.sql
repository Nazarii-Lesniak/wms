CREATE TABLE IF NOT EXISTS partners (
  id UUID PRIMARY KEY,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  partner_code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  role_type VARCHAR(16) NOT NULL,
  contact_name VARCHAR(120),
  work_email VARCHAR(255),
  business_phone VARCHAR(40),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_partners_warehouse_id_id UNIQUE (warehouse_id, id),
  CONSTRAINT uq_partners_warehouse_partner_code UNIQUE (warehouse_id, partner_code),
  CONSTRAINT chk_partners_partner_code_format CHECK (partner_code ~ '^[A-Z0-9_-]{1,40}$'),
  CONSTRAINT chk_partners_name_trimmed_length CHECK (
    char_length(btrim(name)) BETWEEN 1 AND 120
  ),
  CONSTRAINT chk_partners_role_type CHECK (role_type IN ('supplier', 'customer', 'both')),
  CONSTRAINT chk_partners_contact_name_length CHECK (
    contact_name IS NULL OR char_length(btrim(contact_name)) <= 120
  ),
  CONSTRAINT chk_partners_work_email_format CHECK (
    work_email IS NULL OR (
      char_length(btrim(work_email)) BETWEEN 3 AND 255
      AND work_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
    )
  ),
  CONSTRAINT chk_partners_business_phone_length CHECK (
    business_phone IS NULL OR char_length(btrim(business_phone)) <= 40
  )
);

CREATE INDEX IF NOT EXISTS idx_partners_warehouse_role_active
  ON partners (warehouse_id, role_type, is_active);
