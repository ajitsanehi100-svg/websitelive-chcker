-- AISecure Sentinel runner lease hardening (additive; preserve existing job data).
ALTER TABLE artex_jobs ADD COLUMN runner_id TEXT;
ALTER TABLE artex_jobs ADD COLUMN claim_token_hash TEXT;
ALTER TABLE artex_jobs ADD COLUMN lease_expires_at INTEGER;
ALTER TABLE artex_jobs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE artex_jobs ADD COLUMN idempotency_key TEXT;
CREATE INDEX IF NOT EXISTS idx_artex_jobs_lease
ON artex_jobs(status, lease_expires_at, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_artex_jobs_idempotency
ON artex_jobs(organization_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;
