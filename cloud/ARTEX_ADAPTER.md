# AISecure ARTEX Adapter (isolated runner)

## Architecture

AISecure Cloudflare Worker is the control plane. It must never execute ARTEX, shell commands, containers, or scanner binaries. It validates organisation identity, approved EASM scope, written authorisation reference, a fixed safe profile, and a small execution budget before queuing a job in D1.

A separately hosted runner polls only the adapter queue over HTTPS. Keep the runner on a dedicated VM/container host with no route to production management planes, no stored production credentials, strict outbound allow-listing, read-only filesystem where possible, CPU/memory/time limits, and an emergency stop. The runner must independently revalidate the exact target against the signed scope before every action.

## Current safe profiles

- `passive_recon`: passive DNS/CT and publicly indexed metadata only; no target probing.
- `web_posture`: bounded HTTP/TLS/header checks only; no fuzzing, exploit payloads, auth bypass, or state-changing requests.
- `detection_validation`: synthetic events into a designated SIEM test connector; no real account changes.
- `banking_tabletop`: synthetic payment/beneficiary/approval records in a lab; no payment rail or production ledger access.

No arbitrary goals, shell commands, MCP tool specs, credentials, prompt-supplied URLs, or user-defined toolchains may be sent to the runner. Profiles are server-side allow-listed. No credential attacks, phishing delivery, persistence, malware, lateral movement execution, data extraction, destructive actions, or denial-of-service testing.

## Queue contract

D1 table: `artex_jobs` (migration `0012_artex_adapter.sql`). Each job binds one organisation, one approved `attack_scopes` record, one target, one authorisation reference, one fixed profile and a bounded budget. Runner results must be structured evidence (checks, timestamps, status, evidence references, limitations); never accept arbitrary HTML or executable output.

## Required deployment configuration (not configured by this commit)

- Provision the runner on a dedicated isolated host.
- Configure a high-entropy `ARTEX_RUNNER_TOKEN` as a Cloudflare Worker secret and as a runner secret. Never put it in browser code or repository files.
- Implement runner claim/result endpoints with token authentication, per-job scope revalidation, replay protection and audit logging before enabling execution.
- Pin an audited ARTEX fork to an immutable commit and verify its license, dependencies, image provenance and tool inventory. Do not run an unreviewed fork or expose its console to the internet.

## Readiness

This commit adds the data contract and migration only. It does not launch ARTEX or claim that live penetration testing is available. The adapter must remain disabled until the runner, authentication endpoints, audit trail and staging validation are complete.
