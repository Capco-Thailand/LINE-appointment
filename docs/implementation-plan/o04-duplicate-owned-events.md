---
title: Duplicate an owned event as an independent draft
type: feature
ticket: o04-duplicate-owned-events
created: '2026-12-14'
status: built
baseline_revision: 213b426902c607b48295ead49284011acabccf38
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/UX_THEME_FOUNDATION.md, docs/TESTING_STANDARD.md, foundation/docs/ENGINEERING_GUARDRAILS.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/organizer.html, customer-requirement/docs/API.md, customer-requirement/docs/DATABASE.md, customer-requirement/docs/TDD.md, customer-requirement/docs/TEST_PLAN.md]
---

**Ticket:** docs/tickets/o04-duplicate-owned-events.md

<frozen-after-approval reason="human-owned intent">

## Intent

**Traces:** FR-008, BR-021–022, BR-024, AC-034, AC-035, AC-043, Q-01.

An organizer can duplicate an event they own in any lifecycle state, then independently edit the new draft's details, restaurant information, settings, and menu. Publish is a later explicit O03 action requiring a new date and time.

## Boundaries & Constraints

**Always:** Use the authenticated session's account, exact Origin and CSRF, the stored source owner, and the expected source revision. Copy only the allowed event/settings columns and that event's menu in one atomic D1 batch. Each destination event and menu item gets a fresh identity. Preserve explicit menu display order, active flags, and exact satang prices, including null and zero. Keep source revision and rows unchanged. Retrying the same copy action can recover its original result without creating another draft.

**Never:** Carry event date/time, response deadline, invitation token, publication/completion/cancellation timestamps, responses, orders, access grants, payment state, or other participant history into the copy. Do not expose the source's invitation. Keep the source reference internal, and leave the destination in DRAFT.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Owner copies an event with a mix of active, inactive, unknown-price and free menu items | 201 new private DRAFT with copied fields, fresh IDs, and the same menu values and configured display order. Source history and settings stay unchanged. |
| Owner copies an empty or terminal event | The same owner can open the new draft. It has no date, deadline, or invitation. |
| Non-owner, incomplete session, malformed request, stale source, or failed menu insert | Request fails without leaving a partial event, copied menu, or guard row. A participant's share grant does not confer copying permission. |
| Duplicate request in flight or replay after a lost response | The same request key yields one destination. A separate explicit copy action can create another draft. |
| Owner edits the copy and its menu, then publishes | Source detail and menu values remain unchanged. O03 rejects the copy until it has a valid new date/time, and successful publication issues a different invitation. |

</frozen-after-approval>

## Code Map

- Add `POST /api/events/:id/duplicate` with `expectedRevision` and the existing optional idempotency-key form. Reuse the canonical event access query for the response boundary, the event-draft DTO for a new copy, and the F04/O02 D1 CHECK guard and atomic batch pattern. Copy via explicit column lists and verify that inserted menu rows match the guarded source snapshot. Use runtime limits to reject an oversized copy atomically.
- Use existing `events.sourceEventId`, `events.createRequestHash`, and menu fields. Keep identifiers scoped to the acting organizer and source. No schema change is needed.
- On owner canonical details, use the Organizer duplicate handoff. Show the copy effect, handle retry and stale-source feedback, and open the new O01 editor with a visible instruction to enter the new date and time. Reuse O02 and O03 for destination menu editing and publication. Use existing session behavior and safe return paths.

## Tasks & Acceptance

- [x] Before adding duplication, run `node --test --test-name-pattern='O04 AC-034|O04 permission' tests/event-access.test.mjs`. Expect 404 for the missing route. Rerun for exact copy, clean history, fresh IDs, all lifecycle states, and authorization boundaries.
- [x] Run focused `node --test --test-name-pattern='O04 atomic|O04 AC-035|O04 AC-043' tests/event-access.test.mjs`. Confirm missing duplication before the relevant implementation. Verify stale snapshots, injected and ignored write failures, retry/concurrency, isolated edits, date validation, and distinct published links.
- [x] Before adding the UI, run `npm run test:routing -- --grep O04`. Expect the owner action to be absent. Verify owner-only action, post-copy navigation, blank date/deadline, independent editing, distinct publication, and recoverable errors.

## Implementation Notes

- D1 copies the event settings and menu in one guarded batch. The copy statements enumerate the destination columns and read values directly from the source. A CHECK verifies the event insert count and the menu insert count before the transaction commits. D1 enforces its runtime limits within the batch.
- The optional key binds a destination to the organizer, source and original revision. A replay returns the existing destination and its canonical path, including after publication. The browser keeps an unresolved key and revision in per-tab storage across refreshes.
- The owner action is available on canonical details in every lifecycle state. The copied draft opens in O01 with a blank, focused date field. O02 manages the restaurant and menu, and O03 publishes the copy.

## Plan Change Log

## Review Triage Log

| Review finding | Verdict and action |
| --- | --- |
| Fresh item IDs could change visible order for source items with equal display positions | Medium. Fresh UUIDv8 menu IDs preserve the source tie order. The exact-copy test first showed a changed order, then passed. |
| A revoked session could mask a committed replay as stale and clear the retry key | Medium. Check the session before returning stale. The D1 regression first returned 409, then passed with 401 and recovered the same copy after sign-in. |
| A published-copy replay removed the source control without moving focus or announcing recovery | Medium. Focus the destination heading and announce recovery once. Chromium verifies focus and that a later reload does not repeat the announcement. |

## Design Notes

Use the approved Thai duplicate action and explanation adjacent to the source action. After a successful copy, surface the resulting draft and the new date/time requirement. Maintain keyboard focus and responsive layout with the existing controls.

## Verification

Run `npm run check` and `npm run test:routing`. Record each criterion against its observed test output. Archive the full browser HTML report with app and reference captures at 320 and 1280 px.


### Test-first results

| Command | Before implementation | After implementation |
| --- | --- | --- |
| `node --test --test-name-pattern='O04 AC-034\|O04 permission' tests/event-access.test.mjs` | Both tests received the missing route's 404. | Both passed. [Copy and permissions](../../.wrangler/o04-verification/api-copy-and-permission.txt) |
| `node --test --test-name-pattern='O04 atomic\|O04 AC-035\|O04 AC-043' tests/event-access.test.mjs` | All three tests received the missing route's 404. A later regression check failed on the missing canonical path when replaying after publication. | All three passed, including the published replay. [Atomicity, isolation and publication](../../.wrangler/o04-verification/api-atomic-isolation-publication.txt) |
| `npm run test:routing -- --grep O04` | Three tests failed on the missing owner action. | The full routing run passed all four O04 scenarios, including retry after publication. |

### Acceptance evidence

| Criterion | Layer and scenario | Observed result |
| --- | --- | --- |
| AC-034 copy allowed fields | API copy through all stored lifecycle states, including an effective deadline closure and an empty menu. Browser O04 owner copy and editor. | The destination was a private draft with the allowed details, restaurant and settings. Menu rows had fresh IDs and preserved the exact prices, active flags and display order. |
| Clean copy | API AC-034 row and response checks. Browser draft and preview. | Date, time and deadline were blank. The draft had zero carried invitations, lifecycle timestamps, grants, responses, orders and payment history. The canonical response omitted the source reference. |
| AC-035 edit isolation | API and browser O04 independent edits. | Editing copied details, restaurant and menu left the source event, its menu and its history intact. |
| AC-043 new ID and share link | API and browser O04 independent publication. | Duplication returned a fresh event ID. O03 required the date and time and issued a distinct invitation after explicit publication. |
| Owner permission | API O04 permission and write-time checks. Browser O04 owner and participant. | A terminal-event owner could copy. Grantees and outsiders could not copy. Missing or revoked sessions, incorrect Origin or CSRF, malformed input and ownership changes denied the request. |
| Atomicity and retry | API O04 stale, competing, ignored, injected and resource-limited writes. Browser O04 recovery. | Failed writes left zero destination and guard rows. A keyed retry recovered exactly one draft after concurrent requests, lost responses and refresh. Retrying after publication opened that same event. A new key could create a separate draft. |

[API tests](../../tests/event-access.test.mjs) · [Browser scenarios](../../tests/browser/event-duplicate.spec.ts)

On 2026-12-14, Node 26.7.0 and npm 11.19.0 ran `npm run check` on `213b426902c607b48295ead49284011acabccf38` plus the local O04 changes. Lint, typechecking, 60 Node tests and the production build passed. [Quality run](../../.wrangler/o04-verification/quality-review.txt)

`npm run test:routing` passed 51 Chromium 159.0.8154.6 scenarios in 17.7 seconds. Reviewed the copy action and resulting draft beside their Organizer references at 320 and 1280 px. The Thai text wrapped without horizontal overflow, the controls measured at least 44 px, and the new draft focused its empty date field. The complete report archive passed its integrity check and contains 115 PNGs. [Routing run](../../.wrangler/o04-verification/routing-review.txt) · [HTML report](../../playwright-report/index.html) · [Report archive](../../.wrangler/o04-verification/gathering-o04-browser-report-20261214-final.zip)

Report archive SHA-256 `ce348009faf94b18180f3b265777170abb04d137c9752065cfef7f97c30791b5`. Verification used synthetic LINE identities and disposable local D1.
