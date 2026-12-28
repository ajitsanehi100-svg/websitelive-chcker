# URL Reputation Analyzer setup

The AISecure dashboard includes a VirusTotal URL reputation lookup at **Test & Inspect → URL Reputation**.

## Configure the provider secret

1. Create or use a VirusTotal account and obtain an API key that is permitted to use the URL report API.
2. From the repository root, run:

   `npx wrangler secret put VIRUSTOTAL_API_KEY --config cloud/wrangler.toml`

3. Paste the API key when Wrangler prompts. Do not commit the key to Git or put it in browser JavaScript.
4. Deploy the Cloud API Worker using the existing Cloud API deployment workflow.
5. Open the dashboard and test a public URL.

## Behavior and limits

- The Worker calls VirusTotal's existing URL report endpoint and keeps the API key server-side.
- The feature does not submit a new scan when VirusTotal has no report for the exact URL. It returns `NO_EXISTING_REPORT` instead.
- VirusTotal API quotas and account permissions apply. A provider rate limit is shown as a clear error.
- The feature rejects private/local destinations and URLs containing embedded credentials.
- Reputation lookups are not written to Cloudflare D1 and do not require a database migration.
- A result with zero detections is not a guarantee that a URL is safe.
- Do not submit confidential URLs, internal links, or sensitive query strings to third-party threat-intelligence services.
