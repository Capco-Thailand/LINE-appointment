---
title: 'P02 — Let eligible participants report their own payment status'
type: feature
ticket: 'p02-report-own-payment-status'
created: '2026-12-14'
status: draft
baseline_revision: '50dedb0d88ef83283c50924045dabdb91cbf630e'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, customer-requirement/docs/API.md, customer-requirement/docs/SECURITY.md]
---

**Ticket:** docs/tickets/p02-report-own-payment-status.md

**Issue:** [#29](https://github.com/Capco-Thailand/LINE-appointment/issues/29)

<frozen-after-approval reason="Approved product intent">

## Intent

**Traces:** AC-019, AC-020, AC-021, AC-028, AC-031, AC-039. P01 integration: AC-041 and AC-047.

**Problem:** P01 can reset obsolete payment status, but participants cannot report their own status through the app.

**Approach:** Expose the private saved status and revision in the own-response view. Let an eligible participant mark PAID or UNPAID through the authorized event route and refresh the displayed state when the data has changed.

## Boundaries & Constraints

**Always:** Derive the response owner from the session. Check current event access, session, GOING, event status, tracking flag, existing order and expected payment revision at the D1 write boundary. Permit PUBLISHED and CLOSED, including closure by deadline. Preserve the P01 obligation and reset checks. Advance the payment revision and timestamp on a substantive status change and return persisted state. An obsolete revision is a conflict even if the requested status matches.

**Decisions confirmed on 2026-12-14:** Q-07 requires a saved GOING response with food orders and enabled payment tracking. Unknown prices and free orders do not make an otherwise eligible response ineligible. Q-04 hides controls and rejects updates while tracking is disabled. Preserve payment history and show the saved status when re-enabled, subject to P01 resets. These rules do not grant organizers new permission to edit feature switches on published events.

**Never:** Change another account's status, introduce money movement or slips, implement the P03 shared dashboard, or add an organizer override.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-019/020/021 | Owner of a GOING response with an order toggles PAID or UNPAID | Save with current revision; return status, new revision and timestamp. Allow unknown and zero-priced orders. |
| P02 | No response, non-GOING, or GOING with no saved orders | Hide controls and reject writes without changing history. |
| AC-028 | Organizer or participant supplies someone else's identity, or caller lacks access | Reject the attempt. No other account's status, timestamp or revision changes. |
| AC-031 | Event is explicitly or effectively CLOSED | The eligible owner can still report their status. |
| P02 | Event is COMPLETED or CANCELLED | Present eligible saved status as read-only and reject changes. |
| AC-039 | Tracking is off or disabled before the write | Hide controls and block writes while preserving stored history. Re-enabling makes saved status visible again. |
| AC-041/047 | An older payment revision or a competing P01 price update reaches the write | Reject stale revisions and refresh the UI. Verify both commit orders against the real payment and price handlers on disposable D1. |

</frozen-after-approval>

## Code Map

- `src/server/events.ts` owns the authorized event routes and current mutation session check. Wire `PATCH /api/events/:id/my-payment` through this boundary.
- `src/server/event-response.ts`, `src/server/event-payment.ts`, and `src/server/event-menu.ts` own private RSVP snapshots, P01 payment reset and organizer price impact. Reuse their existing access, revision and transaction conventions.
- `src/server/db/schema.ts` already has status, timestamps and payment revision. Use the existing fields.
- `src/shared/event-response.ts` carries the private response contract. `src/client/event-rsvp.tsx` provides Thai history, feedback and reconciliation with canonical event state.
- `tests/event-access.test.mjs` and `tests/browser/event-response.spec.ts` provide disposable fixtures and coverage at public boundaries.

## Tasks & Acceptance

1. **P02 own payment and eligibility.** In `tests/event-access.test.mjs`, cover both toggles, timestamp and revision, same-revision no-op, unknown and free orders, and denial for forged identity, absent or ineligible responses, tracking disabled and terminal events. Verify both forms of CLOSED and history after re-enabling. Run `node --test --test-name-pattern="P02 own" tests/event-access.test.mjs`. Expect Red at the missing route and view fields. Implement the scoped write and response DTO, then record Green.
2. **P02 concurrent payment guards.** In the same file, run `node --test --test-name-pattern="P02 concurrent" tests/event-access.test.mjs`. Force stale revisions, feature toggle or order removal before the write, two competing changes, and both P01 price/payment commit orders through production handlers. Expect Red where the missing atomic boundary cannot preserve current state. Verify rollback and that no status stays PAID against an obsolete obligation. Keep remote D1 evidence separate.
3. **P02 browser self-report and refresh.** Extend `tests/browser/event-response.spec.ts` to cover toggles, unknown totals, disabled and read-only terminal states, CLOSED, and stale refresh. Run `npm run test:routing -- --grep P02`. Expect Red because own payment controls do not exist. Add Thai status, self-report copy, focusable feedback, and refresh that does not discard pending RSVP edits. Record Green with 320 and 1280 px captures.
4. Update `customer-requirement/docs/API.md`, `customer-requirement/TASKS.md` and `customer-requirement/PROGRESS.md` with the contract and evidence. Link Issue #29 in the implementation PR.

## Implementation Notes

Use the proposed `{isPaid, paymentRevision}` request. Treat payment revision as separate from RSVP form revision. Reuse the current response snapshot and reconciliation so that an independent payment request does not overwrite the attendee's pending RSVP or order form edits. Keep any payment fields private to the response owner. Use optimistic concurrency predicates so a toggle cannot publish an obligation reviewed before P01 changed it.

## Plan Change Log

## Review Triage Log

## Verification

- `npm run check` passes lint, strict types, Node tests and build.
- `npm run test:routing` passes browser regressions. Archive the report and screenshots. Use an isolated synthetic preview if local development settings override its origin.
