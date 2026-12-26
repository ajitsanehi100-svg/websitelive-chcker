-- Track Enterprise Taxonomy Library source ownership per organization.
-- Additive migration: existing categories and inventory are preserved.
CREATE TABLE IF NOT EXISTS taxonomy_source_syncs (
  organization_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  source_label TEXT NOT NULL,
  last_sync_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, source_key),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS taxonomy_source_categories (
  organization_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  category_name TEXT NOT NULL,
  created_by_sync INTEGER NOT NULL DEFAULT 0 CHECK (created_by_sync IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, source_key, category_name),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_taxonomy_source_categories_name
  ON taxonomy_source_categories (organization_id, category_name);
CREATE INDEX IF NOT EXISTS idx_taxonomy_source_categories_source
  ON taxonomy_source_categories (organization_id, source_key);
