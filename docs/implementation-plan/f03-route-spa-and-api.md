---
title: Keep SPA navigation and JSON API routing distinct
type: feature
ticket: f03-route-spa-and-api
created: '2026-12-09'
status: built
baseline_revision: 3230bc2c6064e1db87b23af67af63d7d6acf5292
route: oneshot
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/API.md
---

**Ticket:** docs/tickets/f03-route-spa-and-api.md

<frozen-after-approval reason="human-owned intent">

## Intent

Make AC-044 work in a built Worker preview. Browser navigation and reload at an event deep link should render the React event route. The Worker must handle the API prefix and use the documented JSON error envelope, server-generated request IDs, and private no-store caching. Event lookup and authenticated content come from later tickets.

</frozen-after-approval>

## Tasks & Acceptance

- Run `npm run test:routing` using browser navigation, reload, and HTTP requests against a fresh Worker preview. Red should report a failed event-route render, the missing JSON error envelope, and a missing cache header.
- Configure SPA fallback and Worker-first routing for `/api` and `/api/*`. Render the event route and configure Hono request IDs, JSON error handlers, and cache policy. Rerun the browser checks and save the HTML report with the event screenshot.
- Run `npm run test:scaffold`, `npm run build`, `npm run lint`, and `npm run typecheck` to verify the scaffold contracts still hold.

## Implementation Notes

The built preview requests an ephemeral Worker inspector port so it can run alongside local development checks.

## Verification

| Criterion | Verification | Result |
| --- | --- | --- |
| AC-044 event deep link | Chromium navigates directly to `/e/test-token`, checks the rendered event heading, and reloads. | Red returned 404. Green rendered the heading on both loads. |
| AC-044 API boundary | The same Worker preview returns JSON 404 to an HTTP client and to browser navigation for `/api/unknown`. | Red returned plain text. Green returned the expected JSON. |
| Request correlation | Verify the error envelope and independently generated IDs, and match the response header to the body. | Green passed. |
| Private API cache policy | Inspect the shared API cache headers on health success and API 404. | Red had no cache header. Green returned `private, no-store` on both. Authenticated data endpoints arrive in later tickets. |

`npm run test:routing` builds and starts the Worker preview. Playwright 1.65.2 Chromium passed all three scenarios on December 9, 2026. The complete local report is under `playwright-report/`, including the event reload screenshot. The scaffold smoke tests, lint, and strict typecheck also passed.

## Review Triage Log

- Independent review found no blocking defect. The cache evidence covers the shared Worker API policy. Authenticated data response verification belongs with the relevant authenticated routes.
