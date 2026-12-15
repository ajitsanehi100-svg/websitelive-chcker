-- CI-only fixture that reproduces the previously deployed browser-local D1 schema.
CREATE TABLE websites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  url TEXT NOT NULL,
  category TEXT DEFAULT 'Other',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
);
CREATE TABLE audit_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT DEFAULT 'QUEUED',
  total_urls INTEGER,
  completed_urls INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);
CREATE TABLE audit_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  website_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'UNCONFIRMED',
  http_status INTEGER,
  message TEXT,
  tested_at TEXT DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO websites(name,url,category) VALUES('Legacy fixture','https://legacy.example','Other');
INSERT INTO audit_jobs(status,total_urls,completed_urls) VALUES('QUEUED',1,0);
INSERT INTO audit_results(website_id,status,http_status,message) VALUES(1,'UNCONFIRMED',NULL,'legacy row');
