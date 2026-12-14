---
title: 'P02 — Let eligible participants report their own payment status'
type: feature
ticket: 'p02-report-own-payment-status'
created: '2026-12-14'
status: built
baseline_revision: '50dedb0d88ef83283c50924045dabdb91cbf630e'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, customer-requirement/docs/API.md, customer-requirement/docs/SECURITY.md]
---

**Ticket:** docs/tickets/p02-report-own-payment-status.md

**Issue:** [#29](https://github.com/Capco-Thailand/LINE-appointment/issues/29)

**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/29#issuecomment-7691739820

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

| Finding | Verdict and action |
| --- | --- |
| A disabled or ineligible response could still show cached payment status. | Medium, patched. Hide the affected payment view immediately and retain the recovery notice outside the hidden status. |
| A fresh RSVP read could leave payment controls locked after a payment conflict. | Medium, patched. Reconcile the payment conflict on an accepted own-response snapshot without moving focus away from the RSVP action. |
| The payment-first race stopped at stale confirmation. | Medium, patched. A new preview and confirmation now prove the stored payment resets when the unknown price becomes zero. Remote D1 follows in release verification. |
| The earlier plan did not record a comparison with the reviewed payment reference. | Low, patched. Record the comparison at 320 and 1280 px with the browser evidence. |
| The main decision log did not reflect confirmed eligibility and tracking behavior. | Low, patched. Record both decisions and retain the earlier P01 and food decisions. |
| Local evidence is ignored by Git. | Low. Keep the local reports out of source control and use the Gathering quality artifact on the implementation PR as shareable evidence. |

## Verification

- `node --test --test-name-pattern="P02 own" tests/event-access.test.mjs` failed before implementation because the eligible event's missing payment route returned 404. The scenario passed with the guarded route and private view.
- `node --test --test-name-pattern="P02 concurrent" tests/event-access.test.mjs` failed before implementation at the same missing route. The production handlers passed both D1 commit orders after implementation. The organizer's reviewed update reports `STALE_CONFIRMATION` when a payment report commits first.
- `npm run test:routing -- --grep P02` failed before the UI change at the missing payment region. Chromium passed after implementation. The browser report includes application and response mockup captures at 320 and 1280 px, keyboard focus feedback, and read-only history.
- `npm run check` passed lint, strict typecheck, all 87 Node tests, and the production build. [Quality log](../../.wrangler/p02-verification/quality-final.log)
- `npm run test:routing -- --config .wrangler/p02-verification/playwright.config.ts` passed all 62 scenarios after review in Chromium 159.0.8154.6 on 2026-12-14 against the P02 working tree based on `1ad4a7e3512bd714f217107d4a54fde7c94e79a6`. The default preview inherited the workspace development origin and rejected two anonymous mutation checks with 403. Both passed with the isolated synthetic origin. The final report passed its ZIP integrity check, SHA-256 `897d36c6a14e96ce7162d7caddbd7c2219ef6d26a8d9c776825ac5915e0e79c6`. [Browser report and screenshots](../../.wrangler/p02-verification/playwright-report-reviewed.zip) · [Default preview log](../../.wrangler/p02-verification/routing-default.log)
- Compared the application and the approved Response mockup at 320 and 1280 px. Both place the payment panel after the RSVP form and show the same Thai heading, saved status, self-report copy, and action. The mockup uses a full-width action. The application uses a left-aligned action and shows a focused save confirmation above it. At 320 px the helper copy wraps inside both panels. Chromium verified no horizontal overflow at either width and a payment action of at least 44 px. [Response mockup](../../design/page/response.html) · [Focused browser report](../../.wrangler/p02-verification/review-browser-report/index.html)
- The PR's shareable browser evidence is the `playwright-report` artifact uploaded by the Quality workflow. [Quality workflow](../../.github/workflows/quality.yml)

| Criterion | Layer and scenario | Verified result |
| --- | --- | --- |
| AC-019/020/021 | Disposable D1 `P02 own` and Chromium `P02` | The eligible owner toggles both ways, including unknown and free orders. Each change advances the payment revision and timestamp. An eligible current-revision no-op preserves stored history. |
| AC-028 | Disposable D1 `P02 own` and `P02 concurrent` | Identity fields are rejected. Inaccessible events stay private. An access grant or session revoked before the write prevents a mutation. Missing responses, non-GOING responses, and responses without orders cannot report a payment. |
| AC-031 | Disposable D1 `P02 own` and Chromium `P02` | Explicit and deadline-derived CLOSED allow payment updates. COMPLETED and CANCELLED show eligible saved status and reject writes. |
| AC-039 | Disposable D1 `P02 own`, `P02 concurrent`, and Chromium `P02` | Disabled tracking hides status and blocks writes. When disabled tracking is reported during a payment attempt, the browser hides saved status and the action immediately and offers a refresh. Turning tracking off at the write boundary and removing the last order preserve payment history. Re-enabling tracking restores the saved status. |
| AC-041/047 | Disposable D1 `P02 concurrent` and Chromium `P02` | A stale revision conflicts even when the requested state matches. Both commit orders use the production payment and price routes. The price-first path leaves the response UNPAID and rejects the old revision. The payment-first path rejects the stale review, then a fresh confirmation of the unknown-to-zero price change resets PAID and advances the timestamp and revision. A failed D1 batch rolls back. The payment refresh preserves pending RSVP and food edits. An ordinary RSVP save or refresh can also restore the payment action while keeping focus on RSVP feedback. |

Remote D1 verification remains open for the release-wide payment reset accuracy target. All database and browser checks for this plan used synthetic records.
