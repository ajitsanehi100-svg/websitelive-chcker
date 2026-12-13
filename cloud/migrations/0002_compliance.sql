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

