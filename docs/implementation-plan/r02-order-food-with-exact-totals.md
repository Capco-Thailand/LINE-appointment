---
title: 'R02 — Select food and see exact or partial totals'
type: feature
ticket: 'r02-order-food-with-exact-totals'
created: '2026-12-14'
status: built
baseline_revision: '0835c338c400cd525d08d706a7b0bd9c3821a160'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, customer-requirement/docs/API.md]
---

**Ticket:** docs/tickets/r02-order-food-with-exact-totals.md

**Issue:** [#25](https://github.com/Capco-Thailand/LINE-appointment/issues/25)

<frozen-after-approval reason="Approved product intent">

## Intent

**Traces:** AC-009, AC-010, AC-016, AC-017, AC-040, AC-050.

**Problem:** A participant can RSVP but cannot yet choose food or see how much of their order has a known price.

**Approach:** Extend the private RSVP form and its API with food selection, saved quantities and notes, and Thai labels for exact, partial, and unknown totals.

## Boundaries & Constraints

**Always:** Validate current access, session, response deadline, capacity, and menu eligibility at the D1 write boundary. Accept only item IDs from the event. Limit notes to authorized readers. Keep integer satang in storage and use decimal baht strings in the API.

**Decisions confirmed on 2026-12-14:** Keep existing selections for unavailable items and allow decreasing or removing them. Reject adding or increasing unavailable selections. Hide food while the feature is disabled and preserve existing orders for when it is enabled again. Use decimal baht strings and integer satang as described above.

**Never:** Change organizer feature toggle permissions, implement payment resets (P01), or add fees, discounts, split costs, or shared dashboard totals (P03).

## I/O & Edge-Case Matrix

| ID | State or input | Expected result |
| --- | --- | --- |
| AC-009 | GOING with food enabled and valid selections | Save own quantities and optional notes. Zero quantity is unselected. An empty order is valid. |
| AC-010 | Foreign or unknown item, duplicate ID, or ineligible food edit | Reject before writing. Preserve the previous response and orders. |
| AC-016, AC-050 | All selected prices are known, including zero and fractional baht | Return the exact sum. An empty order totals 0.00. |
| AC-017 | Some or all selected prices are unknown | Show the known subtotal for mixed orders and an unspecified price state for all unknown prices. |
| AC-040 | An existing selection becomes unavailable | Show it as unavailable with its saved quantity. Allow a reduction or removal and reject an increase or new selection. |
| R02 | Food is disabled then enabled | Hide food and preserve existing orders during the disabled state. Restore visibility when enabled. |

</frozen-after-approval>

## Code Map

- `src/shared/event-response.ts` defines request and response types shared by Worker and UI.
- `src/server/events.ts` parses the own-response request and maps current-state errors.
- `src/server/event-response.ts` owns the access-scoped snapshot and D1 mutation guard. Reuse the existing RSVP authorization, revision, capacity, confirmation, and payment checks.
- `src/server/db/schema.ts` already stores event menu prices and food orders.
- `src/client/event-rsvp.tsx` owns draft values, refresh, and save feedback. Use its existing form and the project styles in `src/client/styles.css`.

## Tasks & Acceptance

**Execution:**

- [x] In `tests/event-access.test.mjs`, add **R02 saves and prices an own food order** for AC-009/016/050. Run `node --test --test-name-pattern="R02 saves and prices" tests/event-access.test.mjs`. Expect Red because the current API rejects the order fields or omits the saved order and total. Add the contract and guarded persistence, then rerun for Green.
- [x] In the same suite add **R02 guards unavailable and invalid food orders** for AC-010/040 and the disabled feature. Run `node --test --test-name-pattern="R02 guards" tests/event-access.test.mjs`. Expect Red because valid reductions cannot be saved and the disabled view lacks order visibility rules. Check cross-event rejection, preservation, concurrent menu edits, and rollback. Rerun for Green.
- [x] In `tests/browser/event-response.spec.ts`, add **R02 shows Thai food selections and totals** for AC-009/017/040/050. Run `npm run test:routing -- tests/browser/event-response.spec.ts -g "R02"`. Expect Red because the food controls and price states are absent. Add the form controls, read-only history and recoverable validation feedback. Rerun for Green with 320 px and desktop evidence.
- [x] Update `customer-requirement/docs/API.md` with the implemented contract and record decisions and evidence.
- [x] Prepare the implementation PR with its link to Issue #25.

**Acceptance:** Each matrix row has a corresponding passing public API or browser scenario. Existing RSVP clients that omit food fields preserve the prior orders, subject to the existing confirmed departure behavior.

## Implementation Notes

The private RSVP view returns a current menu, the viewer's own saved order, and exact price information when food is enabled. Passing `foodOrders` replaces the selection, and omitting the field preserves it subject to confirmed departure. The D1 batch checks the same menu and order snapshot used to evaluate eligibility and payment impact, then applies the response and order edits together. No schema migration is required.

The form keeps pending quantities and notes across refreshes and shows the saved order when the response is read-only. The payment guard keeps PAID state when the known amount, unknown selections and price completeness stay the same. P01 owns writes that require a payment reset. [API contract](../../customer-requirement/docs/API.md#own-food-order) · [Decision log](../../customer-requirement/docs/DECISIONS.md#2026-12-14--q-03-q-04-and-p-05-food-orders)

## Plan Change Log

## Review Triage Log

| Finding | Verdict and action |
| --- | --- |
| A price change after the participant's read could commit without review. | Medium, patched. The form submits the reviewed event revision and D1 checks it at write time. API tests cover repricing before the request and before the batch. |
| Switching between all unknown and mixed prices at a zero known sum could preserve PAID. | Medium, patched. The payment guard checks price completeness as well as amount and unknown quantities. The D1 test covers adding and removing a free known item. |
| A headcount save could discard hidden draft food edits. | Medium, patched. The form retains hidden pending selections when it saves headcount and identifies them as unsaved. Chromium covers disabling and restoring food. |
| Refresh could reapply an untouched stale quantity or note. | Medium, patched. Draft quantities and notes rebase independently over the latest saved values. Chromium covers both directions. |
| Total tests could pass while omitting a second positive line. | Medium, patched. The API test verifies that 0.01 and 0.02 sum to exactly 0.03. |
| The reviewed diff did not contain a PR link. | False as an implementation defect. PR publication follows review and includes Issue #25. |

## Design Notes

Use the existing own-response mutation guard so an invalid food edit cannot commit an RSVP change. Validate inactive quantities against persisted order rows and calculate totals with exact integer arithmetic before formatting baht values. Preserve the existing block on changes that require a payment reset until P01.

## Verification

- `npm run check` passes lint, types, Node tests, and the build.
- `npm run test:routing` passes browser regressions. Preserve HTML report attachments and compare the food form with the approved handoff at desktop and 320 px.

### Test-first evidence

| Scenario | Red | Green |
| --- | --- | --- |
| `node --test --test-name-pattern="R02 saves and prices" tests/event-access.test.mjs` | The API returned `400 INVALID_REQUEST` for the order field. | The disposable D1 test saved and priced the order, verified an identical retry, and cleared the order. |
| `node --test --test-name-pattern="R02 guards" tests/event-access.test.mjs` | With the first save slice in place, an item disabled immediately before the D1 batch still accepted an increase. | With the batch's snapshot check in place, the test rejected the increase and verified rollback, disabled food, and payment cases. |
| `npm run test:routing -- tests/browser/event-response.spec.ts -g "R02"` | Chromium found no food total after selecting GOING. | Chromium exercised the editor, all price states, conflict recovery, and restored read-only history. |

### Acceptance evidence

| Criterion | Verification | Observed result |
| --- | --- | --- |
| AC-009 | D1 API save, identical retry and read. Chromium selection and save. | The viewer saved same-event quantities and an optional note. Another account's own-response read omitted the note. Zero quantities were unselected and clearing the order succeeded. |
| AC-010 | D1 API invalid IDs, quantities, duplicates, ineligible RSVP and injected write failure. | Invalid and unsuccessful writes preserved the previous response, order and version. |
| AC-016, AC-050 | D1 API prices and exact totals. Chromium zero and fractional baht. | The API distinguished missing, free and fractional prices, returned `0.00` for an empty order and calculated a total larger than the JavaScript safe-integer range exactly. |
| AC-017 | D1 API amount and Chromium Thai copy. | Mixed orders showed the known subtotal. All-unknown orders showed an unspecified-price state. |
| AC-040 | D1 API concurrent disable, reduction and removal. Chromium inactive item recovery. | The saved item persisted when it became unavailable, the increase was rejected, and the attendee could reduce or remove the quantity. Refresh preserved pending quantities and notes. |
| Food disabled and re-enabled | D1 API feature visibility and Chromium read-only history. | The feature hid saved order details and blocked order edits while disabled. Re-enabling it restored the same selections, notes and prices. |

[API scenarios](../../tests/event-access.test.mjs) · [Chromium scenario](../../tests/browser/event-response.spec.ts)

Compared the application and approved prototype at 320 px and a 1280 px viewport. Both stack the Thai controls without horizontal overflow. The application highlights a known subtotal in amber and shows unavailable selections inline for correction. Playwright verified 44 px quantity, note and save controls and attached the application and prototype captures to its HTML report.

Local verification on 2026-12-14 used the R02 worktree based on `0835c338c400cd525d08d706a7b0bd9c3821a160`. After review, `npm run check` passed lint, strict typecheck, 75 Node tests and the production build. Playwright 1.65.2 with Chromium 159.0.8154.6 passed all 59 routing scenarios. The R02 scenario uses an independent event after the first run exposed fixture sharing with R01. The successful routing run used `npm run test:routing -- --config .wrangler/r02-verification/playwright.config.ts` to set the expected origin in the generated preview. The workspace's development settings were preserved.

The quality log, routing log and complete `playwright-report-final.zip` are in `.wrangler/r02-verification/`. The report archive SHA-256 is `2035e097421230e83a61740033439cd740bf490e416e0c204cc8f79afc68dc0f`.
