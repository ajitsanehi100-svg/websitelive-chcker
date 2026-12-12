# ZTSA Auditor API deployment

This directory is the Cloudflare Worker project root.

Cloudflare Workers Git build settings:
- Production branch: `cloud-saas-foundation`
- Root directory: `cloud`
- Build command: leave empty
- Deploy command: `npx wrangler deploy`

The Worker entry point and Wrangler configuration are `worker.js` and `wrangler.toml` in this directory. Do not run this API deployment from the repository `main` branch; that branch does not contain the `cloud/` API project.
