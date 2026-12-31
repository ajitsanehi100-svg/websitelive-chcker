-- AISecure ARTEX adapter: queue and evidence metadata only.
-- The offensive engine runs outside Cloudflare in a separately isolated runner.
CREATE TABLE IF NOT EXISTS artex_jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  target TEXT NOT NULL,
  profile TEXT NOT NULL CHECK (profile IN ('passive_recon','web_posture','detection_validation','banking_tabletop')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','claimed','running','completed','failed','cancelled')),
  authorization_ref TEXT NOT NULL,
  ruleset_version TEXT NOT NULL DEFAULT 'aisecure-safe-v1',
  budget_json TEXT NOT NULL DEFAULT '{"max_duration_seconds":300,"max_requests":30,"max_concurrency":1}',
  result_json TEXT NOT NULL DEFAULT '{}',
  runner_job_ref TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at TEXT,
  completed_at TEXT,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(scope_id) REFERENCES attack_scopes(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_artex_jobs_org_status ON artex_jobs(organization_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_artex_jobs_runner ON artex_jobs(status,created_at);
