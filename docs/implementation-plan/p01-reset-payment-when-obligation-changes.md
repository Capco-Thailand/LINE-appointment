---
title: 'P01 — Reset payment status when the order obligation changes'
type: feature
ticket: 'p01-reset-payment-when-obligation-changes'
created: '2026-12-14'
status: built
baseline_revision: '5b52b705b22433332a91297a6ed14d58b00a95e0'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, design/page/organizer.html, customer-requirement/docs/API.md, customer-requirement/docs/TDD.md]
---

**Ticket:** docs/tickets/p01-reset-payment-when-obligation-changes.md

**Issue:** [#26](https://github.com/Capco-Thailand/LINE-appointment/issues/26)

**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/26#issuecomment-7690865889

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

- Added a server-side signing key per session. Migration `0006_p01_session_confirmation.sql` backfills existing sessions and supplies keys for sessions created during deployment. This keeps previews read-only and lets an unexpired session confirm after an upgrade.

## Review Triage Log

| Finding | Verdict and action |
| --- | --- |
| An equivalent RSVP could accept an unrelated confirmation token. | Medium. Check an explicitly supplied token before returning an equivalent result. Keep the token-free R03 retry path. |
| An unrelated RSVP could cause a 500 on a tracking-disabled departure. | Medium. Bind the exact event revision to reviewed confirmations and return a recoverable conflict for changed payment state. |
| Near-limit preview payloads could fail on apply due to confirmation metadata. | Medium. Reserve bounded space for confirmation fields on apply and keep the preview limit. |
| The backlog marked acceptance complete with remote evidence pending. | Low. Document the local result and leave remote D1 and P02 HTTP verification open. |
| The UI tests did not exercise a departure that clears orders and resets PAID together. | Medium. Cover both warnings, cancellation, and confirmed departure in Chromium. |
| Release-wide reset accuracy is not yet measured. | Deferred to release verification. Disposable D1 covers this ticket's acceptance cases. Remote D1 and the P02 payment route are tracked separately. |

## Verification

- `npm run check` passes lint, strict types, Node tests and build.
- `npm run test:routing` passes browser regressions. Archive the HTML report and screenshots. Use an isolated preview if local settings override its test origin.

### Red-to-green evidence

- The first `P01 own` and `P01 price` HTTP cases returned 404 at their missing POST preview routes. The final `node --test --test-name-pattern="P01 own" tests/event-access.test.mjs` and `node --test --test-name-pattern="P01 price" tests/event-access.test.mjs` runs passed two cases each against disposable D1. [Own-response log](../../.wrangler/p01-verification/p01-own.log) · [Organizer price log](../../.wrangler/p01-verification/p01-price.log)
- `npm run test:routing -- --grep P01` initially failed because neither confirmation heading existed. Both scenarios passed in the isolated preview, including confirmation focus, cancel, same-count stale reviews, retained inputs and the reset notice. The browser tests capture the app and mockups at 320 and 1280 px. [Focused browser log](../../.wrangler/p01-verification/p01-browser.log)

### Acceptance traceability

| Criterion | Verification | Expected and observed outcome |
| --- | --- | --- |
| AC-022, AC-023 | Local D1 API, `P01 own` | Increases and decreases produce exact reviewed totals and reset PAID on confirmation. |
| AC-024, AC-025 | Local D1 API, `P01 own AC-023–026 AC-046 AC-050` | Notes, headcount and substitutions with equal complete totals preserve both status and payment revision. |
| AC-026, AC-050 | Local D1 API, `P01 own` and `P01 price AC-027 previews aggregate impact` | Unknown quantities and completeness change the obligation. Null and free are distinct. Unpaid changes advance the revision without creating a reset timestamp. |
| AC-027 | Local D1 API, both `P01 price` cases. Chromium, `P01 price AC-027 and AC-041`. | Preview returns counts without writes or private rows. Confirm resets affected paid responses, advances affected unpaid revisions and preserves unaffected orders and payments. |
| AC-041, AC-047 | Local D1 API, `P01 price AC-027 AC-041 AC-046 AC-047`. Chromium, both P01 cases. | Stale same-count reviews and altered proposals are rejected. The guarded synthetic payment write races in both commit orders. Remote D1 and the P02 HTTP payment route remain unverified. |
| AC-046 | Local D1 API, second `P01 own` and `P01 price` cases | An injected failure rolls back the participant's departure and order removal. An ignored payment write rolls back the entire price and reset batch. |
| P01 departure and private notice | Local D1 API, second `P01 own` and `P01 price` cases. Chromium, both P01 cases. | Departure requires reviewed payment and order-removal confirmation. Only the response owner sees a notice when a PAID reset occurred. |

### Final local run

- On 2026-12-14, the P01 working tree based on `831c18517bd5de0c25865faed3ceb263940ec357` passed `npm run check` after review with Node 26.7.0 and npm 11.19.0. Lint, strict typecheck, 85 Node tests and the production build passed. The migration regression used a cookie seeded before migration 0006 and confirmed an obligation without issuing a new session. [Quality log](../../.wrangler/p01-verification/quality.log)
- `npm run test:routing -- --config .wrangler/p01-verification/playwright.config.ts` passed all 61 scenarios in Playwright 1.65.2 with Chromium 159.0.8154.6. The isolated preview used synthetic loopback settings after the default preview picked up the workspace's development origin. [Routing log](../../.wrangler/p01-verification/routing.log)
- The complete HTML report archive contains the P01 application and reference captures at 320 and 1280 px. The final archive passed its ZIP integrity check. SHA-256 `a1ab947f784c0e0804cbcc284fbfaab5cdba388ef1c9e35d6e4bc2b89554bbf2`. [Browser report archive](../../.wrangler/p01-verification/playwright-report-reviewed.zip)
