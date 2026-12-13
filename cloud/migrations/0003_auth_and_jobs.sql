-- Required by the existing Worker authentication and job-claim handlers.
CREATE TABLE IF NOT EXISTS org_users (
 id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, email TEXT NOT NULL,
 password_hash TEXT NOT NULL, password_salt TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'viewer', disabled INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_org_users_org_email ON org_users(organization_id,email);
CREATE INDEX IF NOT EXISTS idx_org_users_email ON org_users(email);
CREATE TABLE IF NOT EXISTS user_sessions (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, organization_id TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES org_users(id) ON DELETE CASCADE,
 FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sessions_token_expiry ON user_sessions(token_hash,expires_at);
CREATE TABLE IF NOT EXISTS auth_login_attempts (
 id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL,
 attempted_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email_time ON auth_login_attempts(email,attempted_at);
ALTER TABLE audit_job_items ADD COLUMN claimed_at TEXT;
