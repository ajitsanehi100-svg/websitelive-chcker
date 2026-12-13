-- MANUAL PREFLIGHT ONLY. Do not include this file in Wrangler's migrations folder.
-- The earlier standalone prototype used incompatible audit_jobs / audit_results tables.
-- Inspect first:
--   PRAGMA table_info(audit_jobs);
--   PRAGMA table_info(audit_results);
-- If audit_jobs has legacy columns such as total_urls/completed_urls and audit_results
-- has website_id (rather than organization_id), preserve those tables by renaming them:
ALTER TABLE audit_jobs RENAME TO legacy_audit_jobs;
ALTER TABLE audit_results RENAME TO legacy_audit_results;
-- Then apply 0001_initial.sql through 0004_compliance_enhancements.sql.
-- Do not run the ALTER statements if the tables already have the organization_id-based schema.
-- The legacy websites table is left intact; this migration does not delete it.
