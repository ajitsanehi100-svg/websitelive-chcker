-- Runtime schema required by cloud/worker.js.
-- This migration follows 0001_initial.sql, 0003_auth_and_jobs.sql and 0004_job_claim_leases.sql.

ALTER TABLE website_inventory ADD COLUMN expected_policy TEXT NOT NULL DEFAULT 'Monitor';
ALTER TABLE website_inventory ADD COLUMN risk_level TEXT NOT NULL DEFAULT 'Medium';
ALTER TABLE website_inventory ADD COLUMN risk_score INTEGER NOT NULL DEFAULT 45;
ALTER TABLE website_inventory ADD COLUMN policy_framework TEXT NOT NULL DEFAULT '';

ALTER TABLE audit_results ADD COLUMN http_status INTEGER;
ALTER TABLE audit_results ADD COLUMN error_reason TEXT;
ALTER TABLE audit_results ADD COLUMN redirect_chain TEXT;
ALTER TABLE audit_results ADD COLUMN tls_summary TEXT;
ALTER TABLE audit_results ADD COLUMN gateway_classification TEXT;
ALTER TABLE audit_results ADD COLUMN screenshot_ref TEXT;
ALTER TABLE audit_results ADD COLUMN reviewer_notes TEXT;
ALTER TABLE audit_results ADD COLUMN source_type TEXT;
ALTER TABLE audit_results ADD COLUMN telemetry_json TEXT;

CREATE TABLE IF NOT EXISTS policy_exceptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  exception_id TEXT NOT NULL,
  ticket_reference TEXT,
  approver TEXT NOT NULL,
  reason TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(inventory_id) REFERENCES website_inventory(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_policy_exceptions_org_expiry
ON policy_exceptions(organization_id, status, expires_at);

CREATE TABLE IF NOT EXISTS audit_evidence (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  result_id TEXT NOT NULL,
  final_url TEXT,
  http_status INTEGER,
  error_reason TEXT,
  redirect_chain TEXT,
  tls_summary TEXT,
  gateway_classification TEXT,
  screenshot_ref TEXT,
  notes TEXT,
  source_type TEXT,
  telemetry_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(result_id) REFERENCES audit_results(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_audit_evidence_org_result
ON audit_evidence(organization_id, result_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  actor_id TEXT,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_audit_events_org_time
ON audit_events(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS inventory_policy_history (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  expected_policy TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  policy_framework TEXT,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(inventory_id) REFERENCES website_inventory(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_inventory_policy_history_item
ON inventory_policy_history(organization_id, inventory_id, created_at DESC);

CREATE TABLE IF NOT EXISTS compliance_frameworks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  description TEXT,
  UNIQUE(name, version)
);
CREATE TABLE IF NOT EXISTS compliance_controls (
  id TEXT PRIMARY KEY,
  framework_id TEXT NOT NULL,
  control_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  UNIQUE(framework_id, control_code),
  FOREIGN KEY(framework_id) REFERENCES compliance_frameworks(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS compliance_assessments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  control_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Not assessed',
  evidence TEXT,
  reviewer TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(organization_id, control_id),
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(control_id) REFERENCES compliance_controls(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_compliance_assessments_org
ON compliance_assessments(organization_id, control_id);
