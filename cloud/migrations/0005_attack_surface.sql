-- AISecure External Attack Surface Management (EASM)
-- Additive migration. Apply only after 0004_compliance_enhancements.sql.
CREATE TABLE IF NOT EXISTS attack_scopes (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  target TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK(target_type IN ('domain','ip','api')),
  status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('approved','paused','removed')),
  authorization_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(authorization_confirmed IN (0,1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(organization_id,target),
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attack_scopes_org_status ON attack_scopes(organization_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS attack_scans (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'both',
  target_mode TEXT NOT NULL DEFAULT 'both',
  status TEXT NOT NULL DEFAULT 'queued',
  total_targets INTEGER NOT NULL DEFAULT 0,
  completed_targets INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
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
  asset_type TEXT NOT NULL,
  discovery_source TEXT NOT NULL DEFAULT 'authorised-scope-safe-probe',
  last_observed_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(organization_id,asset),
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(scope_id) REFERENCES attack_scopes(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attack_assets_org_scope ON attack_assets(organization_id,scope_id);

CREATE TABLE IF NOT EXISTS attack_findings (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  scan_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK(severity IN ('critical','high','medium','low','info')),
  confidence TEXT NOT NULL DEFAULT 'potential',
  evidence_json TEXT NOT NULL DEFAULT '{}',
  remediation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','accepted','resolved','false_positive')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(scan_id) REFERENCES attack_scans(id) ON DELETE CASCADE,
  FOREIGN KEY(asset_id) REFERENCES attack_assets(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attack_findings_org_severity ON attack_findings(organization_id,severity,status,created_at DESC);
