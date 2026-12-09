ALTER TABLE audit_job_items ADD COLUMN claimed_at TEXT;
CREATE INDEX IF NOT EXISTS idx_job_items_lease ON audit_job_items(status, claimed_at, created_at);
