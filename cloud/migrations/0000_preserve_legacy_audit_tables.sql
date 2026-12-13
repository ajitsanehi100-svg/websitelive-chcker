-- The earlier browser-local prototype created incompatible audit_jobs/audit_results tables.
-- Preserve their rows under legacy names so 0001_initial.sql can create the SaaS tables.
-- The legacy websites table is deliberately left untouched.
PRAGMA foreign_keys = OFF;
DROP INDEX IF EXISTS idx_jobs_org_status;
DROP INDEX IF EXISTS idx_results_org_time;
DROP INDEX IF EXISTS idx_results_job;
ALTER TABLE audit_jobs RENAME TO legacy_audit_jobs;
ALTER TABLE audit_results RENAME TO legacy_audit_results;
PRAGMA foreign_keys = ON;
