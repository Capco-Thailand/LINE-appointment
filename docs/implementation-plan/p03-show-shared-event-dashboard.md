---
title: 'P03 — Show live attendance, food and payment summaries'
type: feature
ticket: 'p03-show-shared-event-dashboard'
created: '2026-12-14'
status: draft
baseline_revision: 'a78faa5b9d53d5eb9e669d9ecaa7f9d7c2844a49'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/dashboard.html, customer-requirement/docs/API.md, customer-requirement/docs/SECURITY.md]
---

**Ticket:** docs/tickets/p03-show-shared-event-dashboard.md

**Issue:** [#30](https://github.com/Capco-Thailand/LINE-appointment/issues/30)

<frozen-after-approval reason="Approved product intent">

## Intent

**Traces:** AC-014, AC-017, AC-018, AC-029, AC-039.

**Problem:** The dashboard route exists, but authorized viewers cannot see current event attendance, food totals or payment progress there.

**Approach:** Add an authorized dashboard read with a paginated participant list and whole-event summaries. Show the same Thai dashboard to organizer and authorized participants, with private food notes available only to their permitted readers.

## Boundaries & Constraints

**Always:** Use the existing event access predicate independently of the viewer's RSVP. Return private, uncached data from a consistent authorized snapshot. Scope every participant, order and menu join to the event. Filter notes at the server before returning a response. Omit LINE IDs, invitation tokens and session metadata. Use exact integer arithmetic for food amounts and distinguish unknown from free. Calculate progress from all GOING accounts even when some cannot self-report under P02. Hide disabled food and payment sections and keep their stored history. Preserve existing lifecycle, organizer and session boundaries.

**Never:** Infer LINE group membership or actual money received. Implement P04 copying/completion UX, payment mutations, or push notifications.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-014 | GOING responses for two and three people, plus MAYBE and NOT_GOING responses | Show five attendees and two GOING accounts. The participant summary counts other saved RSVP statuses separately. |
| AC-017 | Known prices include zero and fractional baht, and at least one selected menu item has no price | Show the exact known subtotal and the number of distinct unknown-price menu items. Show quantities separately. All unknown has no known subtotal. |
| AC-018 | Organizer or authorized grant holder has no GOING response | Open the dashboard. Anonymous, unrelated or revoked viewers cannot read it. |
| AC-029 | Non-GOING records retain orders or previous payment state | Exclude those records from attendee headcount and food/payment totals. |
| AC-039 | Tracking is disabled, or no GOING accounts exist | Disabled tracking hides the section and corresponding API data. Enabled tracking with no GOING shows the no-data state and null completion percentage. |
| P03 | Some GOING responses have no order | Use all GOING accounts for the denominator, independent of P02 payment controls. |
| P03 | A grant holder opens a page containing their own and another participant's orders | Return the viewer's own notes and omit others. The organizer can see notes for the same event. |
| P03 | Page cursor advances, or a successful RSVP, order, price, or payment change occurs | Pagination changes rows only. Refresh and reentry read a current snapshot, updating the relevant counts without duplicating participant rows. |

</frozen-after-approval>

## Code Map

- `src/server/events.ts` exposes authenticated reads and `canReadEvent`. Add the dashboard read using that boundary. Reuse existing cursor validation and bounded page size conventions where they fit.
- `src/server/db/schema.ts` defines the events, participants, orders and menu relations. Add scoped dashboard queries in `src/server/event-dashboard.ts`; keep grouped aggregates independent of the participant page.
- `src/shared/event-response.ts` has exact food pricing and decimal baht formatting. Share the conventions in a dashboard DTO in `src/shared/event-dashboard.ts`.
- `src/client/event-access.tsx` and `src/client/main.tsx` already route canonical and dashboard pages. Wire the dashboard response and event navigation to a dedicated Thai view, following `design/page/dashboard.html`.
- `tests/event-access.test.mjs` and `tests/browser/event-access.spec.ts` already cover the generic A03 not-found boundary.

## Tasks & Acceptance

1. Add **P03 dashboard access and privacy** to `tests/event-access.test.mjs`. Run `node --test --test-name-pattern="P03 dashboard access" tests/event-access.test.mjs`. Expect Red on the missing route. Prove organizer/author notes, other viewer redaction, generic denial, feature visibility and authorized non-responders. Add the scoped DTO and endpoint, then record Green.
2. Add **P03 dashboard totals and pagination** in the same suite. Run `node --test --test-name-pattern="P03 dashboard totals" tests/event-access.test.mjs`. Expect Red on missing or incomplete summaries. Verify five people/two accounts, exact totals including large products, all-unknown and mixed pricing, GOING-only inclusion, payment denominator, empty states and stable aggregates across pages. Verify a fresh dashboard read after production RSVP/order and payment writes. Record Green.
3. Add **P03 browser dashboard** in `tests/browser/event-dashboard.spec.ts`. Run `npm run test:routing -- --grep P03`. Expect Red on the absent dashboard view. Add participant, food and payment sections, pagination and refresh, with loading/error/empty states. Verify current data after relevant writes and reentry, privacy by role, keyboard behavior, and captures matching the approved reference at 320 and 1280 px. Record Green.
4. Update `customer-requirement/docs/API.md`, `customer-requirement/TASKS.md` and `customer-requirement/PROGRESS.md` with the contract and evidence. Link Issue #30 in the implementation PR.

## Implementation Notes

Use stable bounded participant pagination and aggregate all qualifying rows. Reject malformed cursors and never let pagination participate in authorization. Read again on dashboard entry and manual refresh. Returning after a relevant save must show current data, including payment reports that advance their own revision without advancing event revision. Keep aggregation and note filtering server-side and avoid caching private data.

## Plan Change Log

## Review Triage Log

## Verification

- `npm run check` passes lint, types, Node tests and build.
- `npm run test:routing` passes browser regressions. Archive the report and compare app and approved reference at 320 and 1280 px. Use a synthetic isolated preview when workspace settings would override its origin.
