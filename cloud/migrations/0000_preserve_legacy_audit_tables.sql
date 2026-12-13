-- Preserve the pre-SaaS audit tables before 0001 creates the Worker-compatible schema.
-- Existing records remain available in these legacy tables for later review/import.
DROP INDEX IF EXISTS idx_jobs_org_status;
DROP INDEX IF EXISTS idx_results_org_time;
DROP INDEX IF EXISTS idx_results_job;
ALTER TABLE audit_jobs RENAME TO legacy_audit_jobs;
ALTER TABLE audit_results RENAME TO legacy_audit_results;
