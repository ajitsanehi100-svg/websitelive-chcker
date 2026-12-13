CREATE TABLE IF NOT EXISTS compliance_frameworks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  UNIQUE(name,version)
);
CREATE TABLE IF NOT EXISTS compliance_controls (
  id TEXT PRIMARY KEY,
  framework_id TEXT NOT NULL,
  control_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  FOREIGN KEY(framework_id) REFERENCES compliance_frameworks(id) ON DELETE CASCADE,
  UNIQUE(framework_id,control_code)
);
CREATE TABLE IF NOT EXISTS compliance_assessments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  control_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Not assessed',
  evidence TEXT NOT NULL DEFAULT '',
  reviewer TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(organization_id,control_id),
  FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY(control_id) REFERENCES compliance_controls(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_compliance_org ON compliance_assessments(organization_id,status);

-- ZTSA compliance posture, rich evidence, exceptions and append-only activity.
ALTER TABLE website_inventory ADD COLUMN expected_policy TEXT NOT NULL DEFAULT 'Monitor';
ALTER TABLE website_inventory ADD COLUMN risk_level TEXT NOT NULL DEFAULT 'Medium';
ALTER TABLE website_inventory ADD COLUMN policy_framework TEXT NOT NULL DEFAULT '';
ALTER TABLE website_inventory ADD COLUMN risk_score INTEGER NOT NULL DEFAULT 50;
ALTER TABLE audit_results ADD COLUMN http_status INTEGER;
ALTER TABLE audit_results ADD COLUMN error_reason TEXT;
ALTER TABLE audit_results ADD COLUMN redirect_chain TEXT NOT NULL DEFAULT '[]';
ALTER TABLE audit_results ADD COLUMN tls_summary TEXT;
ALTER TABLE audit_results ADD COLUMN gateway_classification TEXT;
ALTER TABLE audit_results ADD COLUMN screenshot_ref TEXT;
ALTER TABLE audit_results ADD COLUMN reviewer_notes TEXT;
ALTER TABLE audit_results ADD COLUMN source_type TEXT NOT NULL DEFAULT 'agent';
ALTER TABLE audit_results ADD COLUMN telemetry_json TEXT NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS policy_exceptions (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,inventory_id TEXT NOT NULL,exception_id TEXT NOT NULL,ticket_reference TEXT,approver TEXT NOT NULL,reason TEXT NOT NULL,expires_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,FOREIGN KEY(inventory_id) REFERENCES website_inventory(id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS idx_exceptions_org_expiry ON policy_exceptions(organization_id,status,expires_at);
CREATE TABLE IF NOT EXISTS audit_events (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,actor_id TEXT,actor_email TEXT,actor_role TEXT,action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id TEXT,before_json TEXT,after_json TEXT,ip_address TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS idx_audit_events_org_time ON audit_events(organization_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS audit_events_no_update BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT,'audit_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_events_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT,'audit_events is append-only'); END;
CREATE TABLE IF NOT EXISTS audit_evidence (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,result_id TEXT NOT NULL,final_url TEXT,http_status INTEGER,error_reason TEXT,redirect_chain TEXT NOT NULL DEFAULT '[]',tls_summary TEXT,gateway_classification TEXT,screenshot_ref TEXT,notes TEXT,source_type TEXT NOT NULL DEFAULT 'manual',telemetry_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,FOREIGN KEY(result_id) REFERENCES audit_results(id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS idx_evidence_result ON audit_evidence(organization_id,result_id);
CREATE TABLE IF NOT EXISTS inventory_policy_history (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,inventory_id TEXT NOT NULL,expected_policy TEXT NOT NULL,risk_level TEXT NOT NULL,policy_framework TEXT,changed_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,FOREIGN KEY(inventory_id) REFERENCES website_inventory(id) ON DELETE CASCADE);
