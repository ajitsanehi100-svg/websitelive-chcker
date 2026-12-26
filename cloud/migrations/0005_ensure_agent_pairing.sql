-- Ensure the website-to-extension pairing tables exist in the production D1 database.
-- Safe for existing databases: CREATE TABLE IF NOT EXISTS preserves existing rows.
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  version TEXT,
  last_seen_at TEXT,
  status TEXT NOT NULL DEFAULT 'offline',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS agent_pair_codes (
  code_hash TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at TEXT,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_agent_pair_codes_expiry ON agent_pair_codes(expires_at);
