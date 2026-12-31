-- Additive indexes for the dashboard's most frequent filtered and ordered reads.
-- These indexes do not modify or delete existing records.
CREATE INDEX IF NOT EXISTS idx_results_org_inventory_time
  ON audit_results(organization_id, inventory_id, tested_at DESC);

CREATE INDEX IF NOT EXISTS idx_results_org_url_time
  ON audit_results(organization_id, url, tested_at DESC);

CREATE INDEX IF NOT EXISTS idx_exceptions_org_inventory_status_expiry
  ON policy_exceptions(organization_id, inventory_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_inventory_org_enabled_category_name
  ON website_inventory(organization_id, enabled, category, name);

CREATE INDEX IF NOT EXISTS idx_job_items_org_claimed
  ON audit_job_items(organization_id, status, claimed_at, created_at);
