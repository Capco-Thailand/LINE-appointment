---
title: 'P03 — Show live attendance, food and payment summaries'
type: feature
ticket: 'p03-show-shared-event-dashboard'
created: '2026-12-14'
status: built
baseline_revision: 'a78faa5b9d53d5eb9e669d9ecaa7f9d7c2844a49'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/dashboard.html, customer-requirement/docs/API.md, customer-requirement/docs/SECURITY.md]
---

**Ticket:** docs/tickets/p03-show-shared-event-dashboard.md

**Issue:** [#30](https://github.com/Capco-Thailand/LINE-appointment/issues/30)

**Requester approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/30#issuecomment-7692896856

The requester approved the plan commit and explicitly waived the independent plan reviewer and optional POD 4 check for P03 only. The regular quality checks and code review still apply.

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

| Finding | Verdict and action |
| --- | --- |
| Whole-percent rounding could report full payment with an unpaid account. | Medium, patched. Return the computed ratio and format partial results without showing an endpoint. |
| The overview omitted total response accounts and food quantity. | Medium, patched. Show both, with food quantity only when food ordering is enabled. |
| AC-029 evidence seeded non-GOING records without exercising a real departure. | Medium, patched. Confirm departure for a paid GOING response with orders and read all three aggregates again. |
| The local report links do not work in a fresh checkout. | Low. Identify local-only reports and use the implementation PR's quality artifact for shared evidence. |
| Query-plan and release-wide food accuracy evidence were absent. | Deferred to release verification. Record the remaining query-plan, load, and food summary checks separately from this ticket's functional evidence. |

## Verification

- Dashboard access Red: `node --test --test-name-pattern="P03 dashboard access" tests/event-access.test.mjs` returned 404 for an anonymous request expected to reach the authenticated route and return 401.
- Dashboard access Green: the same command passed the authenticated access, notes, event scope, hidden-data and revocation checks.
- Dashboard totals Red: `node --test --test-name-pattern="P03 dashboard totals" tests/event-access.test.mjs` received no whole-event summary where it expected the zero-count summary.
- Dashboard totals Green: the same command passed exact money and quantity, page-independent totals, no-data cases, and fresh RSVP, price and payment reads.
- Browser Red: `npm run test:routing -- --grep P03` reached the authorized canonical event, then failed while looking for its dashboard link.
- Browser Green: the focused command passed both P03 scenarios on Chromium 159.0.8154.6 on 2026-12-14 against the working tree based on `a418c2a87c61edc658dde6bdd70463e0feaca837`. The run includes a confirmed organizer price change that updates the subtotal and resets the affected payment on dashboard reentry. [Local-only focused report and paired captures](../../.wrangler/p03-verification/focused-browser-report-final/index.html)
- Compared the overview and all three detail views against the approved dashboard at 320 and 1280 px. Both use distinct overview and detail panels and the same Thai section controls, with matching wrapping at 320 px. The application replaces prototype controls with live event details, refresh, pagination and payment rows. Chromium verified no horizontal overflow at either width and measured 44 px targets.
- After code review, `npm run check` passed lint, strict types, all 90 Node tests, and the production build. [Local-only quality log](../../.wrangler/p03-verification/quality-reviewed.log)
- `npm run test:routing -- --config .wrangler/p03-verification/playwright.config.ts` passed all 64 Chromium scenarios after code review with the isolated synthetic origin. The final HTML report archive passed its ZIP integrity check with SHA-256 `b2ecbdf498d9bc986869332b079a7a95ed3b2ef085548da79becc3fc496241c6`. [Local-only browser report archive](../../.wrangler/p03-verification/playwright-report-reviewed.zip)
- The shareable CI evidence is the `playwright-report` artifact from this implementation PR's GitHub Actions Quality run. [Quality workflow](../../.github/workflows/quality.yml)
- Post-review, the two focused Node tests and both P03 Chromium scenarios passed. The API returns 99.5% for 199 of 200 and 0.5% for one of 200. Chromium covers partial labels near either endpoint and shows food quantity only while ordering is enabled. [Local-only review-fix browser report](../../.wrangler/p03-verification/focused-browser-report-review-fixes/index.html)

| Criteria | Verification | Result |
| --- | --- | --- |
| AC-014 | Disposable D1 totals and Chromium dashboard | GOING headcounts of two and three display five people and two accounts. Other responses have separate account counts. |
| AC-017 | Disposable D1 totals and Chromium dashboard | Fractional, zero and unknown prices remain distinct. Exact large products, known-only subtotal and all-unknown selection were verified. |
| AC-018 | Disposable D1 access, Chromium dashboard and A03 unavailable route | The organizer and a grantee before RSVP can read. Anonymous, unrelated and revoked access is denied. Only the organizer and response owner see the response notes. |
| AC-029 | Disposable D1 totals and Chromium dashboard | Non-GOING responses do not affect people, food or payment totals. After a paid GOING response confirms departure and order removal, the next dashboard snapshot excludes its headcount, food and payment. Every remaining GOING account counts toward payment progress, including those without orders. |
| AC-039 | Disposable D1 access and totals, and Chromium dashboard | Disabled features hide their data. Enabled tracking shows null completion and the Thai empty state when there are no GOING accounts. |
| P03 paging and current reads | Disposable D1 totals and both P03 Chromium scenarios | Paging changes rows while leaving totals whole-event. Manual refresh and reentry read current data after RSVP, order, payment, and organizer price changes. |

Remote D1 dashboard query plans and load behavior, and the release-wide Food Summary Accuracy target, still need verification. [PRD success measures](../../customer-requirement/PRD.md)
