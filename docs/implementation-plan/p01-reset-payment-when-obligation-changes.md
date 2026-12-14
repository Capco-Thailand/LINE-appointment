---
title: 'P01 — Reset payment status when the order obligation changes'
type: feature
ticket: 'p01-reset-payment-when-obligation-changes'
created: '2026-12-14'
status: draft
baseline_revision: '5b52b705b22433332a91297a6ed14d58b00a95e0'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, design/page/organizer.html, customer-requirement/docs/API.md, customer-requirement/docs/TDD.md]
---

**Ticket:** docs/tickets/p01-reset-payment-when-obligation-changes.md

**Issue:** [#26](https://github.com/Capco-Thailand/LINE-appointment/issues/26)

<frozen-after-approval reason="Approved product intent">

## Intent

**Traces:** AC-022, AC-023, AC-024, AC-025, AC-026, AC-027, AC-041, AC-046, AC-047, AC-050.

**Problem:** Changes to published prices or food selections can make a recorded PAID status incorrect. The current API blocks changes that need payment handling.

**Approach:** Explain the impact before confirmation. Apply the edit and all related payment state changes in one guarded D1 transaction.

## Boundaries & Constraints

**Always:** Use session identity, ownership or event access, lifecycle rules and same-event menu membership. Compare exact integer satang totals, unknown item quantities, price completeness and GOING eligibility. Increment payment revisions for changed obligations even when already UNPAID. Keep the existing RSVP capacity, order-removal confirmation, retry and rollback rules.

**Confirmed on 2026-12-14:** Q-12 shows a return notice only when a previously PAID response was reset. UNPAID responses still advance their payment revision when their obligation changes. P-06 uses non-mutating previews and binds a confirmation to the actor, normalized proposal and reviewed state. A stale confirmation requires a fresh preview before any write.

**Never:** Implement self-reported payment actions (P02), shared dashboard changes (P03), payment settings, refunds or LINE notifications.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-022/023/026/050 | A participant changes a known amount, an unknown selection, price completeness, or leaves GOING | Explain the impact and apply the confirmed change atomically. Reset PAID and bump the obligation revision including for already UNPAID responses. Distinguish null from free. |
| AC-024/025 | Only notes or headcount change, or a fully known total remains equal | Preserve payment status and payment revision. |
| AC-027 | An organizer confirms a published menu price change | Preview the affected PAID count. Apply the price and reset only affected PAID responses. Bump payment revision for all affected obligations and keep unaffected responses unchanged. |
| AC-041/047 | A payment write races with a price change, or a confirmation uses obsolete state | Either operation wins safely. Reject stale input and never leave a response PAID under a superseded obligation. |
| AC-046 | An update within the combined batch fails | Roll back the price, order, response and revision changes together. |
| P01 | An affected participant returns to the response page | Show a private, accessible in-app notice under the approved notice policy. |

</frozen-after-approval>

## Code Map

- `src/server/events.ts` handles menu and response writes and currently surfaces the two payment blocks. Reuse their input, session, version and lifecycle checks.
- `src/server/event-response.ts` has the own-order snapshot and guarded transaction. `src/server/event-menu.ts` scopes menu targets. `src/server/db/schema.ts` already has payment status, revision and timestamps.
- `src/shared/event-response.ts` formats exact amount strings. Reuse existing pricing and keep a consistent payment comparison for preview and apply.
- `src/client/event-rsvp.tsx` and `src/client/event-menu-manager.tsx` own the participant and organizer forms. Preserve pending edits, focus, and the existing reconciliation behavior.
- `tests/event-access.test.mjs` exercises production HTTP handlers with disposable D1. `tests/d1-atomicity.test.mjs` provides the guarded payment-write race seam until P02 adds the public payment route.

## Tasks & Acceptance

1. **P01 own payment obligation.** Add API cases in `tests/event-access.test.mjs` for exact increases and decreases, equal totals, notes, guest count, unknown states, UNPAID revision changes and confirmed departure. Run `node --test --test-name-pattern="P01 own" tests/event-access.test.mjs`. Expect Red because the route rejects changes requiring a reset. Add preview and guarded application, then record Green.
2. **P01 organizer price impact.** Prove preview is read-only, private and bound to the reviewed state. Exercise paid and unpaid responders, unaffected orders, null-to-zero, both payment/price interleavings and injected batch rollback in `tests/event-access.test.mjs`. Run `node --test --test-name-pattern="P01 price" tests/event-access.test.mjs`. Expect Red because the current price mutation rejects ordered items. Reuse the disposable payment race seam without exposing a P02 route. Record Green and distinguish local D1 evidence from remote D1 coverage.
3. **P01 browser confirmation and notice.** Add scenarios in `tests/browser/event-response.spec.ts` and `tests/browser/event-menu.spec.ts` covering preview, cancel, stale refresh retaining edits, confirmation, and the return notice. Run `npm run test:routing -- --grep P01`. Expect Red because both forms lack the confirmation flow and notice. Record Green and capture the app and reference at 320 and 1280 px.
4. Update `customer-requirement/docs/API.md`, `customer-requirement/TASKS.md` and `customer-requirement/PROGRESS.md` with the implemented contract and evidence. Link Issue #26 in the implementation PR.

## Implementation Notes

Use the proposed POST preview routes and keep PUT/PATCH as the apply routes. Recheck the confirmed proposal and its event, response, and affected payment state inside the same guarded D1 write. Keep the organizer preview to aggregate impact, with no participant identities or notes. Use the existing payment reset timestamp for the private return notice. Test stale and changed proposals even when their affected PAID count stays the same.

## Plan Change Log

## Review Triage Log

## Verification

- `npm run check` passes lint, strict types, Node tests and build.
- `npm run test:routing` passes browser regressions. Archive the HTML report and screenshots. Use an isolated preview if local settings override its test origin.
