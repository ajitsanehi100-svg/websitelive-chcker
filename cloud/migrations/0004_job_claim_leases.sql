-- claimed_at is added by 0003_auth_and_jobs.sql.
-- Keep this migration focused on the lease lookup index.
CREATE INDEX IF NOT EXISTS idx_job_items_lease
ON audit_job_items(status, claimed_at, created_at);
