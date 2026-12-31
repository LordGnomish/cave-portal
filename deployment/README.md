# Deployment checks for the panel

The panel is built to plain files; the house server (Caddy) hands them out.
The security headers live in `contracts/panel-1.json`, byte for byte the
same file the house repository serves; a test pins its SHA-256.

- `no_inline.py` runs at the end of `npm run build`. It takes the one
  inline SvelteKit bootstrap of every page, writes it to
  `_app/immutable/first/<first 16 hex of its SHA-256>.js` and leaves
  `<script src="/_app/immutable/first/...js"></script>` in its place.
  Nothing else in the page changes. A page with no script, two scripts,
  attributes on the script, or one already moved stops the build: one
  sentence naming the page, exit 1, and no page changed.
- `headers.py` no longer makes headers. `generate` writes the checksums
  of the pages, scripts and styles next to the headers of the contract;
  `serve` plays the server on 127.0.0.1 over plain HTTP (so no HSTS);
  `verify` asks every page under both of its names, every script and
  style, and one path that is not there. It checks headers, forbidden
  headers, and that every byte is the one of the build, and says which
  script each page has. When the scanner names a script on `/`, it has to
  be that one (`scripts/zap_gate.py`).

Build and look:

    npm run build
    python3 -m unittest discover -s scripts -p 'test_deployment_headers.py'
    python3 -I deployment/headers.py generate build headers.json
    python3 -I deployment/headers.py serve build headers.json &
    python3 -I deployment/headers.py verify build headers.json
    node scripts/test_csp_browser.mjs

The policy means for whoever writes a page: no script, no style and no
handler inside the page (`script-src 'self'`, `script-src-attr 'none'`,
`style-src-attr 'none'`). Write Svelte components; the build moves the
generated bootstrap out for you. Never hand-edit built HTML.

A new page also needs a line in `scripts/test_csp_browser.mjs`: the text
that it shows when it is alive and no house answers. A page that stays
empty is red there. That file is protected, so the line comes in two steps.

When a new SvelteKit writes something else, `no_inline.py` or
`headers.py` names the page and stops. Read the new bootstrap; if it still
only starts the app (`__sveltekit_…`, `document.currentScript.parentElement`,
`.start(`), adjust the check in `headers.py`. Never loosen the policy to
make a build pass. The old history is in git.
