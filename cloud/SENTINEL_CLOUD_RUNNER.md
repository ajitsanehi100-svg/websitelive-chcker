# AISecure Sentinel Cloud Runner

## Topology

- Existing `ztsa-auditor-api` Worker remains the control plane and owns user authentication, tenant identity, approved EASM scope and D1 job records.
- A separate `aisecure-sentinel-runner` Worker is the runner gateway. It has its own deployment, hostname, secret and D1 binding. It must not expose a public unauthenticated job endpoint.
- The runner gateway must only dispatch fixed safe profiles to the independently deployed Sentinel execution service. The execution service must be isolated from the control plane and must not receive production credentials.

## Current API finding — do not activate yet

The existing control-plane routes `/api/artex/runner/next` and `/api/artex/runner/result` authenticate a shared token, but the current claim is not tenant/runner lease-bound and the result update is not bound to a claim token. This is insufficient for production. Do not set `ARTEX_RUNNER_TOKEN` on the existing API Worker and do not start a polling runner until the lease protocol is deployed and tested.

The existing D1 table `artex_jobs` is the queue. Migration 0012 is already present. Additive migration 0013 below adds runner identity, claim token hash, lease expiry, attempt count and idempotency metadata. Apply it only after reviewing the production D1 migration state.

## Required environment

Control-plane Worker secret:
- `SENTINEL_RUNNER_SHARED_SECRET`: high-entropy secret, stored only as a Cloudflare Worker secret. Never commit it or expose it to browser code.

Runner Worker variables:
- `CONTROL_PLANE_URL`: exact HTTPS API origin.
- `RUNNER_ID`: unique stable runner identifier.
- `RUNNER_ENABLED`: must remain `false` until staging acceptance is signed off.

Runner Worker secret:
- `SENTINEL_RUNNER_SHARED_SECRET`: same high-entropy value as the control plane secret.

## Lease protocol

1. Runner authenticates with the shared secret and runner ID.
2. Claim endpoint atomically claims one queued job using a short lease (60 seconds), binds the job to the runner ID and stores only a hash of a random claim token.
3. Claim response includes the one-time claim token, exact tenant, scope, profile, authorisation reference and server budget.
4. Runner validates the profile and exact target scope again before execution.
5. Heartbeats extend only the active lease belonging to the same runner and token hash.
6. Result submission requires matching job ID, runner ID, token hash, unexpired lease and allowed state. A conditional update makes submission single-use.
7. Expired leases are requeued only within a small attempt limit; otherwise jobs fail closed.
8. Cancellation and all transitions append audit events. Result payloads are schema-validated, size-limited and tenant-scoped.

## Activation gates

- [ ] D1 migration 0013 applied and verified in production.
- [ ] Control-plane routes replaced with atomic tenant-bound lease protocol.
- [ ] Separate runner Worker deployed with no public execution route.
- [ ] Both Worker secrets configured using Cloudflare secret commands; no secrets in Git.
- [ ] Runner execution service deployed in an isolated environment with outbound allow-list and no access to private networks.
- [ ] DNS rebinding, redirect-to-private, IPv6, metadata IP, replay, cross-tenant, expired-lease and duplicate-result tests pass.
- [ ] Staging smoke tests pass with a dedicated test tenant and an owned test domain.
- [ ] Emergency stop verified.
- [ ] Production owner approves activation.

Until every gate is complete, keep `RUNNER_ENABLED=false` and do not configure the production runner secret. A Git commit alone does not deploy a Cloudflare Worker or configure its secrets.
