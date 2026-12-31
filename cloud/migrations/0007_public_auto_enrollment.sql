ALTER TABLE agents ADD COLUMN install_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_agents_install_id ON agents(install_id) WHERE install_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS agent_enrollment_limits (
  ip_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
