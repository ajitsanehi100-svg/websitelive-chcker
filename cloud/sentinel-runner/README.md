# AISecure Sentinel runner gateway

This Worker is a **disabled-by-default gateway**, not a scanner. It claims one leased job from the AISecure control plane, forwards the bounded job to a separately operated isolated executor, heartbeats the lease, and submits a single-use result.

## Required secrets

Configure in the Cloudflare Worker secret store (never commit them):
- `SENTINEL_RUNNER_SHARED_SECRET`: same value as the control-plane Worker secret.
- `EXECUTOR_SHARED_SECRET`: executor authentication.
- `RUNNER_CONTROL_SECRET`: protects the optional manual dispatch endpoint.

Set `EXECUTOR_URL` as a Worker variable only after an independently isolated executor is deployed and reviewed. The executor must enforce the fixed profile allow-list, written authorisation, approved scope, DNS/IP/redirect SSRF protections, strict request/time budgets, and evidence schema. It must not accept arbitrary commands or scanner arguments.

## Deployment order

1. Apply migration `0013_sentinel_runner_leases.sql` to the correct D1 database.
2. Deploy the updated control-plane Worker with `SENTINEL_RUNNER_SHARED_SECRET`.
3. Deploy this Worker with `RUNNER_ENABLED=false` and secrets configured.
4. Deploy and validate the isolated executor. Cloudflare Workers do not provide a general native-binary scanner runtime.
5. Run the security test suite described in `../SENTINEL_CLOUD_RUNNER.md`.
6. Only then set `RUNNER_ENABLED=true` and monitor logs. Use the Worker kill switch to disable dispatch immediately.

A Git commit does not deploy Workers, apply D1 migrations, or configure secrets. Do not enable the runner until all activation gates pass.
