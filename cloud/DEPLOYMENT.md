# ZTSA Auditor API deployment

This directory is the Cloudflare Worker project root.

Cloudflare Workers Git build settings:
- Production branch: `cloud-saas-foundation`
- Root directory: `cloud`
- Build command: leave empty
- Deploy command: `npx wrangler deploy`

The Worker entry point and Wrangler configuration are `worker.js` and `wrangler.toml` in this directory. Do not run this API deployment from the repository `main` branch; that branch does not contain the `cloud/` API project.


## R2 evidence storage
Create the R2 bucket `aisecure-audit-evidence` in the same Cloudflare account before deploying this revision. The Worker binds it as `EVIDENCE`.
The API accepts authenticated evidence uploads at `POST /api/evidence?result_id=<audit-result-id>` with a PNG, JPEG, WebP, or PDF request body (maximum 5 MB). It returns an organization-scoped evidence reference; retrieve it through `GET /api/evidence/<encoded-reference>`. The reference is stored in the existing D1 audit result/evidence rows. Existing D1 records are preserved.
