CLOUDFLARE PAGES DEPLOYMENT — FIXED REDIRECT ISSUE
==================================================
The previous _redirects file contained:
  / /index.html 200
Cloudflare detected this as an infinite rewrite loop (error 100324). The _redirects file has now been removed. Cloudflare Pages serves index.html at the site root automatically; no root rewrite is needed.

DASHBOARD / DIRECT UPLOAD
1. Extract this ZIP.
2. Upload the CONTENTS of the pages-upload folder to Cloudflare Pages Direct Upload.
3. Do not include wrangler.toml in the dashboard asset upload.
4. Deploy and open the assigned *.pages.dev URL.

WRANGLER PAGES CLI
Use the pages-cli folder, which includes wrangler.toml:
  npx wrangler login
  npx wrangler pages project create ztsa-live-access-auditor
  npx wrangler pages deploy . --project-name=ztsa-live-access-auditor

If the Pages project already exists, skip the project-create command.
IMPORTANT: Use "wrangler pages deploy", not "wrangler deploy". The latter deploys a Worker script, not a Pages project.

This package includes static website assets and the Chrome Extension ZIP download.
The website edition performs manual verification; automated browser tab testing is in the Chrome Extension.
