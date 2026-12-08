CREATE TABLE IF NOT EXISTS farmers (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  locality TEXT NOT NULL,
  main_crops TEXT NOT NULL,
  farm_size_ha NUMERIC(10, 2) NOT NULL DEFAULT 0,
  survey_status TEXT NOT NULL DEFAULT 'draft',
  updated_at TIMESTAMPTZ NOT NULL,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);