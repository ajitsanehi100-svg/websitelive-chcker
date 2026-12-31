# AISecure Sentinel — Original Feature Architecture

Status: architecture baseline; not a completed or deployed scanner.

AISecure Sentinel is an independently implemented security-assessment product. ARTEX is used only as a public feature reference. Do not copy ARTEX source, prompts, UI assets, schemas, or implementation details into this directory. Any future third-party code reuse must be reviewed and documented with its exact licence and notices before integration.

## Product scope

Sentinel provides authorised, bounded security posture assessment and evidence management. It is not an autonomous exploitation framework.

## Feature coverage plan

| Capability | AISecure Sentinel implementation |
|---|---|
| Asset inventory and relationships | Tenant-scoped asset registry for approved domains, subdomains, services and endpoints; deduplication and provenance |
| Assessment planning | Deterministic profile planner that creates bounded checks from an approved scope; no open-ended agent tool execution |
| Task and step tracking | Job state machine, immutable activity events, per-step status and cancellation |
| Evidence collection | Structured observations with timestamps, target, check ID, response metadata and redacted evidence |
| HTTP posture | Bounded GET/HEAD checks for security headers, redirect behaviour, cookie flags and TLS endpoint metadata |
| DNS posture | DNS record inventory and resolution history; reject private, loopback, link-local, reserved and metadata destinations before any connection |
| TLS posture | Certificate validity, expiry, hostname match, chain metadata and protocol/cipher observations using safe handshakes |
| Findings | Severity, confidence, affected asset, rationale, evidence references, remediation and verification state |
| Retesting | Repeat only the same safe check and compare results; no exploit-based verification |
| Browser evidence | Optional user-initiated capture for a single approved browser tab; redact credentials, cookies and tokens by default |
| Reports and exports | Tenant-scoped PDF/CSV/JSON reports, evidence index and audit history |
| Human approvals | Explicit approval for scope changes and any active network check; default-deny |
| Policy controls | Fixed profiles, request/time budgets, per-tenant quotas, deny lists and cancellation |
| LLM assistance | Optional summarisation and remediation drafting over already-collected evidence; model output cannot invoke tools or expand scope |
| Integrations | Authenticated API adapter with tenant binding, runner leases, replay protection and strict result schemas |

## Safe profiles

- `passive_recon`: no target requests; process user-supplied or approved public metadata.
- `web_posture`: maximum 10 requests, maximum 120 seconds, only approved public hostnames and safe HTTP/TLS checks.
- `detection_validation`: offline review of supplied logs or synthetic events; no target requests.
- `banking_tabletop`: synthetic banking scenario walkthrough only; no production transaction, account or ledger actions.

## Security architecture requirements

1. Every job is bound to a tenant, user, authorisation reference, exact approved host scope and policy version.
2. DNS is resolved immediately before connection. Every resolved address is checked; redirects are revalidated at every hop. Block private, loopback, link-local, multicast, reserved and cloud metadata ranges.
3. No arbitrary URL fetches, shell commands, browser automation against arbitrary targets, user-supplied scripts, or arbitrary tool arguments.
4. Enforce request count, wall-clock, response-size and concurrency budgets server-side.
5. Runner claims use an unguessable lease bound to one job and tenant. Results require the same runner identity and active lease; leases expire and cannot be replayed.
6. Validate state transitions and result schemas; reject stale, duplicate, cross-tenant and oversized results.
7. Encrypt secrets, redact credentials and session material, and avoid storing response bodies unless explicitly needed and approved.
8. Append audit events for authorisation, scope changes, approvals, execution, cancellation, export and deletion.
9. Keep the runner isolated from the SaaS control plane and disable execution until isolation and staging tests pass.
10. LLMs may explain evidence but must never override policy or execute tools.

## Delivery sequence

1. Complete and execute unit tests for policy and target validation.
2. Implement evidence models, tenant-aware asset registry and job state machine.
3. Implement DNS, TLS and HTTP posture modules with SSRF and redirect protections.
4. Add findings, deterministic severity mapping, retests and export formats.
5. Harden the API queue and runner lease protocol before enabling any runner.
6. Add UI panels and tenant-scoped API integration.
7. Run isolated staging tests, dependency/licence review, security review and deployment verification.

## Explicit exclusions

No exploitation, credential attacks, phishing delivery, malware, persistence, lateral movement, data extraction, destructive actions, denial-of-service/load testing, stealth/evasion, or production banking transactions. Only checks explicitly permitted by the selected profile are executable.

## Current implementation status

The existing `sentinel/policy.py` is an initial policy foundation, not a complete engine. The policy tests are present but must be executed and expanded. No runner should be considered provisioned or operational until deployment and end-to-end tests prove it.
