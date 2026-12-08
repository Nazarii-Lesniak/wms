CREATE TABLE IF NOT EXISTS system_foundation_markers (
  marker_key TEXT PRIMARY KEY,
  marker_value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO system_foundation_markers (marker_key, marker_value)
VALUES ('schema_foundation', 'initialized')
ON CONFLICT (marker_key) DO NOTHING;
