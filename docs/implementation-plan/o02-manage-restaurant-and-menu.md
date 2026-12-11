---
title: Manage restaurant details and event menus
type: feature
ticket: o02-manage-restaurant-and-menu
created: '2026-12-11'
status: built
baseline_revision: 55eedbb6fb55f4ca4a192df44cc66862f9dafc7d
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/UX_THEME_FOUNDATION.md, docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/organizer.html, customer-requirement/docs/API.md, customer-requirement/docs/DATABASE.md, customer-requirement/docs/TDD.md]
---

**Ticket:** docs/tickets/o02-manage-restaurant-and-menu.md

<frozen-after-approval reason="human-owned intent">

## Intent

**Traces:** AC-007, AC-008, AC-040, FR-004, FR-009–011, O02 acceptance criteria.

The organizer can save the four approved restaurant fields and add, edit, order and disable menu items scoped to one event. Blank price stays unknown. Zero displays as zero baht. Disabling preserves existing orders.

## Boundaries & Constraints

**Always:** Reuse event access, session, Origin and CSRF rules. Writes require the owner, same-event item, current event revision, and DRAFT or effectively open PUBLISHED status. A menu change and its event revision commit together. Treat the deadline boundary as closed. Validate exact nonnegative decimal prices (up to two decimals, within PRD Decimal(12,2)) and store integer satang. Preserve old orders and payment data when disabling a menu item.

**Later tickets:** Keep payment-affecting published price changes blocked until P01 can update the price and affected payment state atomically. Q-05/O05 owns the CLOSED general-field allowlist. R02 owns selection rules for historical inactive items. O03 owns publish validation.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Owner sets restaurant name, address, map URL and contact | Event details persist and reopen with their saved values. Invalid URLs and protected fields fail without a write. |
| Owner creates blank-price, zero-price and fractional-price menu items | Blank returns null, zero returns 0.00, and exact satang round-trip. Invalid signs, precision and overflow return validation errors. |
| Owner disables a published item with an existing order | Item becomes inactive and retains its identity. Stored orders and payment state are unchanged. Authorized participant lists offer active items only. |
| Published price mutation would affect an existing payment obligation | Conflict before changing price, older orders, payments, or the event revision. |
| Non-owner, foreign item, expired deadline, terminal event, stale/concurrent revision | Deny the request or return conflict. At most one competing write for a revision succeeds. |
| Owner opens the menu manager on a phone | Thai form contains event restaurant fields, an ordered menu list, price guidance, inline errors and a clear confirmation before disabling. |

</frozen-after-approval>

## Code Map

- Use `src/server/events.ts` canonical access and lifecycle logic for the new handlers. Reuse `events`, `menuItems`, `eventResponses`, `foodOrders`, and the F04 CHECK-guarded D1 batch pattern. No schema change is needed. Restaurant write fits a single conditional update.
- Use `GET/POST /api/events/:id/menu` and `PATCH /api/events/:id/menu/:menuId`. Include restaurant fields and current revision in the organizer view. Save restaurant fields via `PATCH /api/events/:id/restaurant` so published writes stay limited to those fields.
- Link the authorized editor from canonical event details through `src/client/event-access.tsx` and `src/client/main.tsx`. Include the route in validated LINE return paths. Use the existing Thai app controls and Organizer reference.

## Tasks & Acceptance

- [x] Before restaurant implementation, run `node --test --test-name-pattern='O02 restaurant' tests/event-access.test.mjs`. Expect 404 from missing route. Rerun for persisted fields, protected input, access and lifecycle restrictions.
- [x] Before menu implementation, run `node --test --test-name-pattern='O02 menu' tests/event-access.test.mjs`. Expect missing routes. Rerun for exact prices, owner and cross-event checks, published obligation guard, retained historical orders, and concurrent/failed batch writes.
- [x] Before adding the UI, run `npm run test:routing -- --grep O02`. Expect the editor link or form to be missing. Rerun to verify price labels, add/edit/disable, restaurant save, error recovery and owner-only navigation.

## Implementation Notes

- Restaurant PATCH accepts the four nullable restaurant fields and `expectedRevision`. It returns the saved fields and revision. Canonical organizer details include the four fields and advertise the editor only for DRAFT or effectively open PUBLISHED events.
- Menu GET returns ordered items. The organizer response includes the restaurant values, edit permission and event revision. Authorized participants receive active items. Menu POST and PATCH return the saved item with the new event revision.
- The menu batch checks owner, lifecycle, revision, requested item and price impact before its writes. The guard also checks that each write affected one row. An affected GOING order blocks a published price change regardless of the reported payment state. New items append by default and explicit display order sets their position.
- The Thai editor retains other forms' entries across each save. After a conflict, the latest data fills untouched fields, and edited fields keep their pending values and show the current saved value for review.

## Plan Change Log

## Review Triage Log

- The first quality gate found an O01 assertion that expected an empty action list for the published owner. The assertion now expects the O02 restaurant and menu action and still checks that the draft PATCH fails and that participants have no organizer actions.

| Review finding | Verdict and action |
| --- | --- |
| A conflict reload after closure could discard the new-menu form | Medium. Keep the existing form and values visible with editing disabled. |
| CSRF rotation recovery could unmount the menu forms | Medium. Reload the token in place when the current session is valid. |
| Reloading after a lost create response could cause duplicate dishes | Medium. Retain a create key across retries and reconcile the original item. |
| Default append order could tie with the largest supported order | Low. When a default append overflows, request an explicit order. |
| A literal invitation token of `menu` could match the menu endpoint | Medium. Preserve the static invitation route's precedence and verify it with a stored token. |
| Deadline tests covered the initial access read only | Coverage gap. Verify a deadline change just before the atomic write. |
| Ignored local evidence paths are only available in the implementation worktree | Low. Keep the local archive and include the shared GitHub Actions report with the PR. |
| Formatting-only menu edits could overwrite newer values after conflict recovery | Medium. Compare canonical menu values when selecting pending changes. |

## Design Notes

Group restaurant fields and event menu on the owner page. Keep record-specific saves and disable confirmation close to their controls. Read and display the updated event revision so one form action does not stale the other. Preserve inputs on field errors and stale conflicts.

## Verification

Run `npm run check` and `npm run test:routing`. Match each criterion to an API or browser result. Archive the HTML report with app/reference captures at desktop and 320 px. Use synthetic D1 records including historic orders and payments for boundary tests.

### Test-first results

| Seam | Red result | Green result |
| --- | --- | --- |
| `node --test --test-name-pattern='O02 restaurant' tests/event-access.test.mjs` | Restaurant PATCH returned 404 | Saved values, protected fields, authenticated owner access and lifecycle restrictions passed in D1 |
| `node --test --test-name-pattern='O02 menu' tests/event-access.test.mjs` | Menu POST returned 404 | Prices, ordering, access, historical orders, payment conflict, rollback and concurrency passed in D1 |
| `npm run test:routing -- --grep O02` | The editor link was missing and LINE return fell back to Home | Owner and participant Chromium scenarios passed after adding the editor and LINE return path |

### Acceptance evidence

| Criterion | Scenario and layer | Result |
| --- | --- | --- |
| AC-007 unknown price | API exact-price scenario asserts JSON null and SQLite null. Chromium adds a blank-price dessert and shows unknown price. | Pass |
| AC-008 zero price | API exact-price scenario asserts `"0.00"` and SQLite 0. Chromium adds free water and sees ฿0.00 before and after reopening. | Pass |
| AC-040 preserved historical orders | API history scenario disables an ordered item, compares the original payment and order rows, and checks active-only participant choices. Chromium disables an ordered published item and verifies the retained price, quantity and payment revision. | Pass |
| Non-owner and foreign item rejection | API history scenario verifies participant and outsider denial, foreign item rejection and untouched data. Chromium verifies the participant sees no editor link and gets the generic unavailable screen on direct navigation. | Pass |
| Restaurant save and edit permissions | API restaurant scenarios verify all four fields, stale revision, Origin/CSRF, protected fields and lifecycle gating. Chromium verifies inline URL validation, persisted fields and stale recovery. | Pass |
| Exact decimal limits and ordering | API exact-price scenario round-trips the maximum value, rejects invalid inputs and compares stored integer satang. Chromium edits a fractional price and changes the displayed order. | Pass |
| Published payment guard | API history scenario blocks numeric and null price changes while allowing the same price and a price change affecting a historical non-GOING response. Chromium shows the conflict and preserves the entered price. | Pass |
| Atomic revisions and failed writes | API concurrency scenario submits two batches at the same revision, observes one commit and one conflict, and proves aborts and ignored writes roll back. Chromium changes restaurant and menu records in sequence with the updated revision. | Pass |
| Thai form at 320 px | Chromium verifies scroll width, control heights, labels, inline error focus and the disable confirmation. The HTML report carries app and Organizer reference captures at 320 and 1280 px. | Pass |

[API scenarios](../../tests/event-access.test.mjs) · [Browser scenarios](../../tests/browser/event-menu.spec.ts)

Verification ran on 2026-12-11 after the review fixes against local changes over `55eedbb6fb55f4ca4a192df44cc66862f9dafc7d`. `npm run check` passed lint, strict typecheck, all 47 Node tests and the production build. [Quality run](../../.wrangler/o02-verification/quality-final.txt)

`npm run test:routing` passed all 44 scenarios in 15.4 seconds with Chromium 159.0.8154.6. Seven scenarios cover O02 using controlled LINE sign-in and disposable D1. The preview Worker returned private JSON 401 responses for all four new route-and-method combinations with no session. The 320 and 1280 px app captures were visually compared with the Organizer reference for the grouped fields, Thai labels, price guidance and action placement. [Routing run](../../.wrangler/o02-verification/routing-final.txt) · [HTML report](../../playwright-report/index.html) · [Report archive](../../.wrangler/o02-verification/gathering-o02-browser-report-20261211-final.zip)

Archive SHA-256 is `cb1793bf7db36cbbf815fb852e22bf203afe71c1cea10d6e00b96d640f238caa`. The later P01, O05, R02 and O03 integration boundaries remain as approved.

The final run covers the legacy `menu` token, deadlines changing at the write boundary, normalized stale edits, session rotation and a committed create retried after reload. The ZIP passed integrity validation and includes 87 PNGs. The shared PR quality run uploads the full HTML browser report.
