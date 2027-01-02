# Cave Portal

A local-first, backend-independent web interface for room panels, smart-home status and home energy management. One client, shared contracts, independently implemented native backends.

## Current status

**Research prototype, not a production controller.** The default branch contains a static fixture-based dashboard; it does not operate real devices. The [digital-twin research PR](https://github.com/LordGnomish/cave-portal/pull/3) adds local geometry import, 2D and isometric views, read-only charging and HEMS shadow projections, and verification of generated native backend fixtures. These additions are still draft, not part of a released product. The example data are fictional even where a fixture field names a live source.

## Local development

Use Node.js with built-in TypeScript stripping, npm, Python 3 and a clean checkout. Use the checked-in lockfile. Initial package and browser downloads need internet; the built example itself does not.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run dev -- --host 127.0.0.1
````

Open the local address printed by Vite. Choose a room to inspect synthetic status. No account or real device configuration is needed.

## Verification

```sh
python3 contracts/reference.py
npm audit --audit-level=high
npm test
npm run build
npm exec --offline -- playwright install chromium
npm run test:e2e
````

The static output is `build/`. See [the workflow](.github/workflows/research-portal.yml) for the actual hosted verification steps. On the draft PR, the extra scripts [`scripts/native-room-e2e.sh`](https://github.com/LordGnomish/cave-portal/blob/6370eea6ca0e9ff88130a0140b212dde91a9e35e/scripts/native-room-e2e.sh) and [`scripts/native-charging-e2e.sh`](https://github.com/LordGnomish/cave-portal/blob/6370eea6ca0e9ff88130a0140b212dde91a9e35e/scripts/native-charging-e2e.sh) rebuild a pinned Blood backend on x86-64 Linux, compare exact fictional native output, then run browser tests. Native fixture replay is not a live authenticated service.

## Architecture

- SvelteKit/Vite static client, typed presentation and contract checks in `src/lib/`, routes in `src/routes/`, test fixtures in `contracts/`.
- Room-first default interaction; full-home views and shared contracts allow both Rattle and Blood backends without two separate UI codebases.
- A stale or missing value remains unknown, never silently zero. Device bindings and imported geometry are data, not permissions. Real room mapping stays in a separate private configuration.
- No production actuator API is enabled by the prototype. Local network identity, authentication, capability authorization and owner-approved migration must precede real control.

See the [iOS companion](https://github.com/LordGnomish/cave-ios) for the native mobile client. For draft contract evidence, see PR #3 files rather than assuming it is shipped on main.

## Contribution and release criteria

Open focused PRs with a synthetic fixture, positive and negative tests, a reproducible build command, and an update to the affected contract and README. State which evidence is source review, native build, synthetic end-to-end, or real-device verification. Record the exact reviewed commit and CI run in the PR; do not treat green fixture tests as release or deployment evidence. Never commit household floorplans, identifying device metadata, credentials, private URLs, logs or operational configuration. Public CI uses only fictional data and no household access. Keep the existing controller authoritative until an independently verified, owner-approved migration.

## Related public projects

- [Cave Smart Home (Rattle)](https://github.com/LordGnomish/cave-smart-home) and [Cave Smart Home (Blood)](https://github.com/LordGnomish/cave-smart-home-blood): alternative native backend research.
- [Energy (Rattle)](https://github.com/LordGnomish/evcc-rattle) and [Energy (Blood)](https://github.com/LordGnomish/evcc-blood): EV and HEMS research.
- [Homelab MCP (Rattle)](https://github.com/LordGnomish/homelab-mcp-rattle) and [Homelab MCP (Blood)](https://github.com/LordGnomish/homelab-mcp-blood): native MCP admission research, not a production replacement.
