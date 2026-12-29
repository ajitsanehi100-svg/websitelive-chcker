-- AISecure External Attack Surface: additive, isolated tables.
-- Existing inventory, audit and compliance records are intentionally untouched.
CREATE TABLE IF NOT EXISTS attack_scopes (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  target TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('domain','ip','api')),
  authorization_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (authorization_confirmed IN (0,1)),
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','paused','removed')),
  created_by TEXT NOT NULL DEFAULT 'workspace-owner',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(organization_id,target),
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attack_scopes_org_status ON attack_scopes(organization_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS attack_scans (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'both' CHECK (mode IN ('discovery','assessment','both')),
  target_mode TEXT NOT NULL DEFAULT 'both' CHECK (target_mode IN ('domain','ip','both')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','cancelled')),
  total_targets INTEGER NOT NULL DEFAULT 0,
  completed_targets INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL DEFAULT 'workspace-owner',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attack_scans_org_time ON attack_scans(organization_id,created_at DESC);
CREATE TABLE IF NOT EXISTS attack_assets (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  asset TEXT NOT NULL,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('domain','ip','api')),
  discovery_source TEXT NOT NULL DEFAULT 'manual-authorised-scope',
  last_observed_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(organization_id,asset),
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(scope_id) REFERENCES attack_scopes(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attack_assets_org_type ON attack_assets(organization_id,asset_type,created_at DESC);
CREATE TABLE IF NOT EXISTS attack_findings (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  scan_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('critical','high','medium','low','info')),
  confidence TEXT NOT NULL DEFAULT 'potential' CHECK (confidence IN ('confirmed','potential','not_verified')),
  evidence_json TEXT NOT NULL DEFAULT '{}',
  remediation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','fixed','false_positive')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(scan_id) REFERENCES attack_scans(id) ON DELETE CASCADE,
  FOREIGN KEY(asset_id) REFERENCES attack_assets(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attack_findings_org_status ON attack_findings(organization_id,status,severity,created_at DESC);
