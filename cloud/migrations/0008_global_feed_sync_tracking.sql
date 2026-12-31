-- Global feed ownership ledger. Additive only: no existing inventory rows are modified.
CREATE TABLE IF NOT EXISTS global_feed_syncs (
  organization_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  source_label TEXT NOT NULL,
  category TEXT NOT NULL,
  last_sync_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, source_key),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS global_feed_items (
  organization_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  created_by_sync INTEGER NOT NULL DEFAULT 0 CHECK (created_by_sync IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, source_key, inventory_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (inventory_id) REFERENCES website_inventory(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_global_feed_items_inventory
  ON global_feed_items (organization_id, inventory_id);
CREATE INDEX IF NOT EXISTS idx_global_feed_items_source
  ON global_feed_items (organization_id, source_key);
