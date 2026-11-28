ZTSA LIVE WEBSITE ACCESS AUDITOR — TWO EDITIONS
================================================
1) chrome-extension/ = Chrome extension with automated background-tab inspection and tab auto-close.
   Install from chrome://extensions -> Developer mode -> Load unpacked -> select chrome-extension.
   Dashboard key in this supplied build: ajit (client-side convenience gate only; not secure authentication).

2) cloudflare-pages/ = Static hosted website edition.
   Deploy the contents of cloudflare-pages to Cloudflare Pages using its Direct Upload flow.
   Full instructions: cloudflare-pages/README_DEPLOY.txt.
   The hosted edition performs manual verification only; it cannot inspect cross-origin web page text from a normal website.

Cloudflare Pages deploy will assign a *.pages.dev URL. This is not the same as the existing *.workers.dev Worker URL. Uploading these files to Pages does not automatically replace or configure the old Worker hostname.

Inventory: 266 entries copied from the supplied source package.
