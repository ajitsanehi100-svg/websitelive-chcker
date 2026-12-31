# ZTSA Compliance & Live Website Access Auditor

A Cloudflare-hosted organizational dashboard for URL inventory, expected-policy posture, browser-based access evidence, audit queues, exceptions and reporting.

## Project layout

```
/
  index.html                    Responsive dashboard and workspace bootstrap
  style.css                     Dashboard styling
  cloud-app.js                  Dashboard API client, filters, imports and exports
  extension-bridge.js           Web-to-Chrome-extension bridge
  background.js / content.js    Existing Chrome extension execution flow
  manifest.json                 Chrome extension manifest
  seed/compliance-inventory.json Starter URL inventory (45 sample records)
  cloud/
    worker.js                   Cloudflare Worker API
    wrangler.toml                Worker, custom domain and D1 binding
    migrations/
      0001_initial.sql           Organization, inventory, jobs, agents, results
      0002_compliance.sql        Compliance framework assessment register
      0003_auth_and_jobs.sql     RBAC users, sessions, login attempts, job claims
      0004_compliance_enhancements.sql Policy, risk, evidence, exceptions, append-only audit events
      0005_attack_surface.sql       Authorised EASM scopes, scans, assets and findings
```

## Cloudflare setup

1. Confirm `cloud/wrangler.toml` binds D1 database `ztsa-auditor-db` to `DB` and uses the database ID configured for your account.
2. In the Cloudflare Worker `ztsa-auditor-api`, add a Worker secret named `BOOTSTRAP_SECRET`. Generate a long random secret and do not put it in GitHub or frontend source.
3. Before migrations, inspect the existing D1 schema. This project previously used legacy `audit_jobs` and `audit_results` tables. If `audit_jobs` has `total_urls/completed_urls` and `audit_results` has `website_id` instead of `organization_id`, run the two rename statements in `cloud/PREFLIGHT_LEGACY_SCHEMA.sql` first. This preserves the old tables as `legacy_audit_jobs` and `legacy_audit_results`; do not drop them. Do not run the rename statements if the tables already have the new organization schema.\n4. Apply migrations to the same D1 database bound to the API, in order: 0001, 0002, 0003, 0004, 0005. Use Wrangler D1 migrations or the D1 SQL console. Do not skip or reorder migrations.
5. Deploy the API Worker using `cloud/wrangler.toml`, then deploy the static dashboard from the repository root.
5. Open the dashboard. Expand First-time workspace setup, enter the API URL, the Worker secret, organization name, initial Admin email and a password of at least 12 characters. The bootstrap secret is not stored in browser local storage.
6. Sign in with the Admin account.
7. Select Load starter inventory. Review and approve each expected policy before using it as an enforcement baseline.
8. In the dashboard, generate a Chrome extension pairing code and pair the installed extension. Keep the extension connected while queued jobs are running.

## Roles

- Admin: organization user administration and full workspace control.
- Security Reviewer: inventory/policy updates, exceptions and review functions.
- Auditor: queue jobs and submit manual review results.
- Viewer: read-only dashboard access.

The bootstrap owner is the first Admin. Admin user provisioning is available at `POST /api/users`.

## Policy posture logic

Expected policy: `Allow`, `Block`, `Monitor`, `Conditional`.
Observed result: `ACCESS ALLOWED`, `BLOCKED`, `UNCONFIRMED`, or `NOT TESTED`.

- Allow + ACCESS ALLOWED = POLICY MATCH
- Block + BLOCKED = POLICY MATCH
- Active and unexpired exception = APPROVED EXCEPTION
- Opposite observed result for Allow/Block = DRIFT / VIOLATION
- Monitor and Conditional are review states, not automatic pass/fail results.
- Unconfirmed and not-tested remain explicitly unresolved.

## Import file columns

CSV/TSV header example:

```csv
URL,Name,Category,Expected Policy,Risk Level,Policy Framework
https://example.com,Example,Developer & code hosting,Monitor,Medium,NIST CSF 2.0
```

TXT supports one URL/domain per line. URL/domain is normalized to HTTPS when no scheme is supplied. Import is an upsert by organization + URL.

## API route inventory

- `GET /api/health`
- `POST /api/bootstrap` (Worker secret required; one time)
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET/POST /api/users` (Admin only)
- `GET /api/inventory`, `POST /api/inventory/import`
- `GET /api/compliance/posture`, `PUT /api/policies`
- `GET/POST /api/exceptions`
- `GET /api/audit-events` (append-only records)
- `POST/GET /api/jobs`, `POST /api/jobs/stop`
- `POST /api/results/manual`, `GET /api/results`
- `POST /api/agents/pair-code`, `POST /api/agents/pair`
- `GET /api/agent/jobs/next`, `POST /api/agent/results`, `POST /api/agent/heartbeat`

## Evidence contract for the Chrome agent

The agent result endpoint accepts the existing job item plus `status` and optional `detail`, `page_title`, `final_url`, `http_status`, `error_reason`, `redirect_chain` (array), `tls_summary`, `gateway_classification`, `screenshot_ref`, `notes`, and `telemetry` (object). Screenshot files should be stored in a private R2 bucket; D1 stores only an object key. Do not send large screenshot base64 strings to D1.

## Security notes

- Public unauthenticated workspace mode is disabled in `cloud/wrangler.toml`.
- Never expose `BOOTSTRAP_SECRET`, organization API tokens or agent bearer tokens in frontend code.
- Keep R2 evidence private and authorize access with short-lived signed URLs.
- D1 audit events are append-only at the SQL layer using update/delete-blocking triggers.
- A browser connectivity failure is not proof that a policy blocked a URL. Use `UNCONFIRMED` unless a gateway decision is evidenced.
- Starter expected policies are illustrative defaults, not approved organizational policy or legal/compliance certification.

## External Attack Surface

Open the External Attack Surface module from the AISecure dashboard navigation. The module requires an authenticated Owner, Admin or Security Reviewer session and an explicit written-authorisation confirmation for each registered scope. It supports domains, public IPv4 targets and public HTTP(S) API URLs. The initial assessment is deliberately non-destructive: public DNS A/AAAA/CNAME/MX/NS/TXT/CAA lookups, passive certificate-transparency subdomain discovery and a single-hop HTTP HEAD/header check. Certificate-transparency subdomains are recorded as passive discoveries and are not automatically probed. It does not perform exploit attempts, brute force, credential testing or intrusive port scanning. Findings include confidence labels and evidence; missing headers are review indicators rather than proof of exploitability. Apply migration 0005 before using the module.


## External Attack Surface — Phase 2 Intelligence

The Phase 2 panel adds explicit, on-demand passive intelligence correlation:
- OpenPhish public feed matching for authorised targets and DNS-resolving lookalike-domain candidates. Lookalikes remain potential indicators unless a feed match is observed; DNS existence alone is not proof of phishing.
- Have I Been Pwned domain exposure aggregation when `HIBP_API_KEY` is configured and the domain is verified with HIBP. AISecure stores only aggregate counts and does not store raw email addresses or passwords.
- Shodan indexed public-service intelligence when `SHODAN_API_KEY` is configured. Results are third-party indexed observations, not live port scans.
- Behavioural correlation compares authorised assessment observations and flags DNS A-record and HTTP status changes.
- An explainable weighted exposure score and a browser-generated printable security assessment report (use the browser's Save as PDF option).

Optional Worker secrets (never put API keys in frontend files):
```sh
npx wrangler secret put HIBP_API_KEY --config cloud/wrangler.toml
npx wrangler secret put SHODAN_API_KEY --config cloud/wrangler.toml
```

The score is a deterministic, explainable weighted model, not a generative-AI verdict. The intelligence run is user-triggered, not continuous 24/7 monitoring. Phishing candidates and indexed-service results require analyst validation. HIBP domain search requires domain verification and API access. No credentials are tested, retrieved or stored.


## External Attack Surface — Phase 3 Control Simulation

The EASM control simulation is a non-traffic readiness exercise for authorised scopes. Operators mark controls only after checking their actual vendor configuration:
- Firewall ingress default-deny and source allowlisting
- Phishing URL reputation and malicious-link blocking
- WAF managed rules and application-layer protection
- Application rate limiting
- DDoS provider protection, origin shielding and response readiness

The run stores a simulation record and potential findings for controls not confirmed. A checked control means the operator marked it as verified; AISecure does not independently authenticate firewall, WAF or CDN configuration in this simulation. No DDoS traffic, exploit payloads, phishing messages, port scans or stress tests are generated. Use vendor-native dashboards or an isolated authorised lab for technical validation.


## External Attack Surface — Comprehensive Attack Scenario Library

The EASM Phase 3 library evaluates 20 defensive control areas:
- Network/perimeter: firewall policy, exposed services/source restrictions, DDoS resilience, DNS hijack/spoofing, TLS downgrade.
- Web/API: SQL injection and XSS defensive controls, CSRF/SSRF mitigations, API authorisation, bot abuse and rate limiting.
- Identity/email: phishing and malicious URL protection, password-spraying prevention and credential-stuffing prevention, MFA fatigue protection, business email compromise controls.
- Endpoint/cloud/data: malware/ransomware resilience, cloud IAM and misconfiguration governance, data-exfiltration monitoring, lateral movement controls, supply-chain security and secrets/key protection.

This is a defensive readiness/tabletop simulation. A checked scenario means an authorised operator marked the relevant defensive controls as verified in the actual vendor console. Unchecked controls create potential findings with remediation guidance. It does not execute attacks, send phishing messages, attempt credentials, run malware, exploit web applications, scan ports, or generate DDoS/load traffic. Technical validation requires approved vendor-native integrations or an isolated lab with explicit written authorisation.
