---
title: Scaffold the local Gathering application
type: feature
ticket: f01-scaffold-local-app
created: '2026-12-09'
status: built
baseline_revision: 925aaf0a8a86c7d884a7d6d9441c7d02d88e073c
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
---

**Ticket:** docs/tickets/f01-scaffold-local-app.md

<frozen-after-approval reason="human-owned intent">

## Intent

Give a fresh checkout one reproducible npm workflow for local React and Hono development and a baseline quality check. Use the approved same-origin Cloudflare stack and safe examples with synthetic or empty values. F05 owns CI quality enforcement.

</frozen-after-approval>

## Tasks & Acceptance

- Run `node --test tests/scaffold.test.mjs` before scaffolding. The public HTTP check should fail because there is no runnable Vite/Worker app, and the ignore check should fail because credential paths have no rules.
- Configure Vite, Wrangler, the client entry, the Hono health route, strict TypeScript, ESLint and Tailwind/shadcn. Rerun the same checks and expect HTML at `/`, JSON at `/api/health`, and ignored credential and Worker paths.
- Run `npm ci`, `npm run build`, `npm run lint`, and `npm run typecheck`. The lockfile install and all checks must pass.

## Implementation Notes

## Verification
| Criterion | Verification | Result |
| --- | --- | --- |
| Lockfile install | `npm ci --prefer-offline --no-audit` on Node 26/npm 11 | Passed. |
| SPA and Worker startup | `npm run test:scaffold` starts Vite, asserts HTML and the transformed React entry, then requests the Hono health endpoint. | Red returned HTTP 404 before wiring. Green returned 200 for both entries and the expected health JSON. |
| Quality checks | `npm run build`, `npm run lint`, `npm run typecheck` | All passed after the lockfile install. |
| Safe examples | `npm run test:scaffold` verifies ignored local paths with `git check-ignore --no-index` and checks that the example exists. | Red found `.dev.vars` unignored. Green covered each path and the example. |

## Review Triage Log

- Fixed the Git ignore test to detect an ignored tracked example and a missing example.
- The SPA smoke check now verifies that Vite serves the transformed React entry.

## Plan Change Log

The Cloudflare Vite plugin is pinned to the supported 1.x line because 2.x requires its own configuration format. Sharing `wrangler.jsonc` keeps the local build and Wrangler commands on the same configuration.
