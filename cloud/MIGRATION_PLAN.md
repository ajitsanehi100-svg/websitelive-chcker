# Migration plan: browser-local auditor to cloud SaaS

## Preserve
- 266 existing website inventory records and their name/category/URL fields.
- The existing category names and 38-category expanded master list.
- CSV/TXT import, manual URL add, category filters, selected/category/all tests, notifications, tab lifetime 0–60 seconds, auto-close, CSV export, and ACCESS ALLOWED/BLOCKED/UNCONFIRMED semantics.
- Compliance assessment prompts and evidence fields from the 2.2.0 package.

## Target source of truth
D1 owns organizations, categories, inventory, audit jobs, job items, agents, results and report metadata. Pages only renders data returned by the API. Extension local storage is restricted to agent credentials, tab duration, and a short-lived in-progress queue; it must not be treated as the authoritative inventory or historical result store.

## Execution modes
1. Website start: user selects all/category/selected inventory; Pages calls POST /api/jobs. Agent polls GET /api/agent/jobs/next, tests the URL in its local Chrome/network context, then POSTs the result.
2. Extension start: extension dashboard asks the API for cloud inventory, then creates a job through POST /api/jobs using its organization-authorized website session or a dedicated start permission. Agent executes the same queue and posts results.
3. Website receives result updates by polling GET /api/jobs and GET /api/reports/summary initially; move to WebSockets/Durable Objects or Server-Sent Events only if live push is needed.

## Rollout gates
- Deploy D1 schema and API to a staging Worker.
- Bootstrap a staging organization; pair one Chrome agent.
- Import inventory in batches and verify count, distinct URLs, category distribution, and sample rows against source inventory.
- Connect website UI and extension adapters; run one test per result status.
- Validate stop/resume, duplicate result handling, expired agent pairing, offline agent reconnect, and tab auto-close.
- Only after staging passes, point the production Pages site and extension at the production Worker.
- Keep a dated D1 export and rollback commit before cutover. Do not remove legacy local data until reconciliation succeeds.
