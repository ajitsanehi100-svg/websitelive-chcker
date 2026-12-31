# AISecure Deployment Administrator Setup

The deployment console is intentionally independent of D1. It reads GitHub Actions deployment history and queues rollback runs through GitHub; deployment IDs are GitHub Actions run IDs and each version is pinned to the immutable commit SHA.

## Required Cloudflare Worker secrets

Set these secrets on the `ztsa-auditor-api` Worker (do not commit them):

```bash
npx wrangler secret put DEPLOY_ADMIN_SECRET --config cloud/wrangler.toml
npx wrangler secret put GITHUB_DEPLOY_TOKEN --config cloud/wrangler.toml
```

- `DEPLOY_ADMIN_SECRET`: generate a unique 32-byte random secret, for example `openssl rand -hex 32`. Share it only with the designated administrator. The dashboard holds it in memory for the current page; it is not written to localStorage.
- `GITHUB_DEPLOY_TOKEN`: a fine-grained GitHub token limited to this repository with **Actions: Read and write** and **Contents: Read**. It is stored only as a Cloudflare Worker secret.

The repository and branch are non-secret Worker variables in `cloud/wrangler.toml`:
- `DEPLOY_REPOSITORY=ajitsanehi100-svg/websitelive-chcker`
- `DEPLOY_BRANCH=cloud-saas-foundation`

## Release and rollback behavior

- Every frontend/API deployment is listed with its GitHub Actions run ID, run number, component, status, timestamp, and full commit SHA.
- Rollback selects a prior successful run and dispatches the corresponding workflow with that exact SHA.
- Frontend rollback redeploys the frontend files from that commit.
- API rollback redeploys the Worker/config from that commit but **does not roll back D1 migrations or delete database data**. The current schema remains forward-only. Verify old Worker/schema compatibility before an API rollback.
- GitHub Actions logs remain the authoritative audit record. The deployment console does not write deployment history into D1, avoiding extra D1 reads/writes.

## D1 daily quota behavior

The API health endpoint classifies Cloudflare D1 error 7500 / daily row-read quota exhaustion as `D1_DAILY_READ_LIMIT` and returns the next UTC reset time. The UI can display a specific quota warning. The application cannot raise the Cloudflare Free-tier quota itself; the limit resets daily or the account plan must be upgraded.

## Activation checklist

1. Set both Worker secrets above.
2. Deploy `ztsa-auditor-api` with the updated `cloud/worker.js` and `cloud/wrangler.toml`.
3. Open Policy & Compliance → Administrator · Deployment & Rollback.
4. Enter the administrator secret and load deployment history.
5. Test frontend rollback using a previous successful frontend run first. Only test API rollback after checking D1 schema compatibility.

If either secret is missing, the console fails closed and will not expose deployment history or queue deployments.
