---
title: Submit an RSVP within event capacity
type: feature
ticket: r01-submit-rsvp-with-capacity-guards
created: '2026-12-14'
status: built
baseline_revision: 291fc00beecac930f50de641a0e70d4edee01aa9
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/UX_THEME_FOUNDATION.md, docs/TESTING_STANDARD.md, foundation/docs/ENGINEERING_GUARDRAILS.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, customer-requirement/docs/API.md, customer-requirement/docs/DATABASE.md, customer-requirement/docs/DECISIONS.md, customer-requirement/docs/TEST_PLAN.md]
---

**Ticket:** docs/tickets/r01-submit-rsvp-with-capacity-guards.md

**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/24#issuecomment-7688326979

<frozen-after-approval reason="human-owned intent">

## Intent

**Traces:** FR-013, FR-014, FR-017, BR-002, BR-005, BR-010, BR-023, BR-024, AC-011–015, AC-029–030, AC-032–033, AC-045.

An authorized organizer or participant can view the event and save their own RSVP as GOING, MAYBE, or NOT_GOING. Show the saved outcome and eligible headcount, and prevent overbooking and stale overwrites.

## Boundaries & Constraints

**Always:** Use exact Origin and CSRF on writes. The actor comes from the authenticated session, and access is based on A03 ownership or an established grant. In the same D1 write transaction, check the active session, effective PUBLISHED status and deadline, latest guest settings and capacity, and the actor's own response version. Count GOING people including the respondent, exclude their old count when editing, and keep totals within the supported exact range. Non-GOING contributes zero to headcount and eligible food/payment totals. Write one RSVP per event and account and increment the event revision on a substantive change. Preserve other participants' rows and use explicit input and response allowlists.

**Scope limits:** Use an actor-scoped optimistic version so independent accounts may both commit if their combined headcount fits. Payment-affecting transitions with enabled tracking stay blocked until P01 provides an atomic reset. R02/R03 own food editing and the complete response editor. P03 owns dashboard aggregation. Use existing O05 closure and reopen rules. Do not add payment controls or expose anyone else's RSVP, orders, grants, or LINE identity.

**Q-02, approved 2026-12-14:** Ask the participant to confirm before clearing their own existing food orders when moving from GOING to MAYBE or NOT_GOING. Bind the confirmation to the version of the response they reviewed. An eligible confirmed change clears those orders in the same transaction as the RSVP update. Cancellation or failure preserves the old response and orders. The existing P01 block applies before any such write requiring a payment reset.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Authorized actor creates or changes their RSVP | Persist one row, preserve first-save time, return current own response and safe count summary. |
| GOING with malformed count, guest-disabled count other than one, or count above the response limit | Reject without mutations. MAYBE/NOT_GOING use zero. |
| Concurrent accounts both fit, or contend for the final seats | Both fit and persist, or only the fitting write commits. A subscriber can revise their own count at capacity without double counting. |
| Two tabs submit conflicting changes for the same account, or an identical save is retried | A stale change cannot overwrite the winner. An identical retry can recover the saved result without creating a second row. |
| Anonymous, foreign actor fields, missing access, closed event, or deadline reached while writing | No RSVP, order, or revision change. A valid reopen restores authorized response writes. |
| Owner closes the event while a participant responds | Verify both commit orders through the production HTTP routes. The response is rejected if the close wins. |
| Changing away from GOING with existing orders, or a payment reset required | A safe change prompts for confirmation and clears only the actor’s orders atomically. A required payment reset blocks the write until P01. |

</frozen-after-approval>

## Code Map

- Extend `src/server/events.ts` with private `GET/PUT /api/events/:id/my-response`. Reuse its A03 access predicate, current session checks, F04/O02 mutation guard, and the O05 `openResponsePredicate()`. Validate and upsert the actor's response, update the event revision, and return a fresh response through the same guarded transaction.
- For the unimplemented proposed API's `expectedRevision`, use a server-issued actor-scoped token from own GET. An existing `updated_at` value can serve as the token if changed writes advance it strictly even in the same millisecond. Null represents an absent own response. Check the latest event settings and capacity in the transaction. No schema addition is needed with this design.
- Place the Thai RSVP form on the existing canonical event route. Display the event and seat information, three status choices, number controls for GOING, validation, conflict recovery and read-only state. Use O05 snapshot timing, the Response UX reference and existing focus/access patterns.

## Tasks & Acceptance

- [x] Red then Green for `node --test --test-name-pattern='R01 RSVP|R01 access' tests/event-access.test.mjs`. Expect missing endpoint. Verify own-only reads, protected-field denial, all statuses, guest rules, idempotent repeated save, timestamps, and summary filtering.
- [x] Red then Green for `node --test --test-name-pattern='R01 capacity|R01 deadline|R01 payment' tests/event-access.test.mjs`. Verify both fit and last-seat races, same-account conflicts, safe totals, rollback, actor exclusion, O05 close/reopen and exact deadline, Q-02 confirmation and the P01 gate. Use production HTTP handlers with disposable D1.
- [x] Red then Green for `npm run test:routing -- --grep R01`. Expect the form to be absent. Verify signed-in RSVP, keyboard controls, saved state, guest and capacity feedback, closure/reopen, protected access, and relevant Q-02 handling.

## Implementation Notes

- The private own-response endpoint uses the session actor and canonical event access. The response version is the actor's persisted `updated_at` value, and new writes advance that value even when the database clock has yet to tick. Identical retries return the current saved outcome without advancing the event revision.
- The D1 batch validates the current actor, lifecycle, guest settings, capacity, version and side-effect gates. It checks that the response and event revision writes each affected one row. The transaction reads the resulting response and GOING summary from the same batch. Headcount uses an exact safe-integer boundary and counts GOING people outside the actor's prior response.
- A confirmed departure clears the actor's food orders within the RSVP transaction. P01 owns the reset required for affected responses with payment tracking enabled. The Thai form preserves pending edits alongside the latest saved answer and uses the O05 server snapshot for deadline refresh.

## Plan Change Log

## Review Triage Log

| Finding | Verdict | Route and evidence |
| --- | --- | --- |
| Identical retry can report obsolete success | Medium | Patch. `saveOwnResponse` awaited the body after reading the session, lifecycle and response. A close during that await could return the earlier open snapshot without entering the guarded batch. Read the current snapshot after parsing. |
| Refresh can submit an untouched stale selection | Medium | Patch. `accept` carried every initialized draft into the new response version. Derive the draft from the latest saved response until the participant edits it, then keep the complete pending answer across refresh. |
| Latest-data action can leave canonical details stale | Medium | Patch. `acceptResponseSnapshot` advanced the revision while spreading previous display data. Refresh canonical details through the existing GET when the RSVP revision advances. |
| URL-only meeting location disappears | Medium | Patch. The two-column SQL fallback skipped a valid `locationUrl` supported by O01, O03 and O05. Use the existing publication location function. |
| Deadline can drop keyboard focus | Medium | Patch. The focused response control unmounted without a focus target when the form became read-only. Announce closure and restore focus when the form held it. |
| PRD §19 measures missing from verification | Medium | Record pending evidence. The browser scenarios verify functionality, while the one-minute completion and 80% completion rate require observed users and product measurement. |


| Finding | Resolution |
| --- | --- |
| Applying the event cap to a non-GOING edit prevented a participant from freeing seats on an already over-capacity event. | Capacity predicates apply to GOING requests. The local exact-range test exercises a decline on a legacy over-capacity event. |
| The existing O04 assertion matched both the copy confirmation and the RSVP loading status. | The assertion identifies the exact announcement and still checks focus on the recovered event heading. |
| The RSVP panel introduced a form and refresh button on A03's read-only cancelled screen. | Terminal history renders the saved response without the RSVP controls. The cancellation test waits for the history and asserts the screen stays read-only. |

## Design Notes

Use the approved Response prototype for the attendee form and Thai status labels. Keep pending edits separate from the current value on a conflict. Surface all current limits and use the status message or first invalid field as the focus target.

## Verification

Run `npm run check` and `npm run test:routing`. Record per-criterion evidence and archive the HTML report with app and reference screenshots at 320 and 1280 px. Record that the local disposable D1 race does not establish remote D1 behavior for AC-045. A merge to main triggers the configured staging migration/deployment workflow and needs the applicable deployment authorization.

### Test-first results

| Command | Before implementation | After implementation |
| --- | --- | --- |
| `node --test --test-name-pattern='R01 RSVP\|R01 access' tests/event-access.test.mjs` | The missing endpoint returned 404 in place of session enforcement and headcount validation. | Both API scenarios passed against disposable D1. |
| `node --test --test-name-pattern='R01 capacity\|R01 deadline\|R01 payment' tests/event-access.test.mjs` | The missing route returned 404 and did not reach the D1 race barrier. | Four API scenarios passed against disposable D1. |
| `npm run test:routing -- --grep R01` | The canonical page lacked the RSVP form and event facts. | Three Chromium scenarios passed. |

### Acceptance evidence

| Criterion | Layer and scenario | Observed result and remaining coverage |
| --- | --- | --- |
| GOING headcount and guest-disabled rule | D1 API, R01 RSVP and settings change before the write. Chromium, keyboard and headcount validation. | The API accepted positive whole numbers within the per-response limit, rejected invalid values, and enforced a single person when guests were disabled. The browser focused the invalid headcount and displayed changed limits. |
| AC-011 | D1 API, concurrent accounts both fit. | Two production PUTs entered the D1 batch barrier together and both persisted under the limit. Remote D1 concurrency coverage remains open. |
| AC-012 | D1 API, repeated save, own version conflict and timestamps. Chromium, save and reload. | A repeat returned the existing row and preserved the event revision. A substantive edit preserved the first-save time and advanced the response version. Only one same-account conflicting edit committed. A stalled identical retry rechecked the saved response after another edit. Refresh rebased an untouched form and preserved a pending headcount edit. |
| AC-013 | D1 API, own-only access. Chromium, unrelated event. | Anonymous, ungranted and invalid Origin/CSRF requests were denied. Actor and payment/order fields were rejected. An organizer's read showed only their own response and the safe event count. |
| AC-014 | D1 API, combined GOING counts. Chromium, capacity and saved summary. | Two and three people produced five across two accounts. P03 owns verification of the Dashboard that presents these totals. |
| AC-015 / AC-045 | D1 API, last-seat contention, exact-integer ceiling and revision/order rollback. Chromium, capacity recovery. | Only the fitting write committed. The actor's previous count was excluded on edit. Rejected writes preserved response, order and revision state. A non-GOING edit could free seats in a legacy over-capacity event. AC-045 still requires remote D1 race verification. |
| AC-029 and Q-02 | D1 API, NOT_GOING summary and confirmed departure. Chromium, P01 block, cancel, stale confirmation and fresh confirmation. | NOT_GOING contributed zero people. Confirmation cleared only the actor's orders. Cancellation, stale confirmation, a required payment reset and injected failures preserved saved state. P03 owns the eligible food and payment Dashboard totals. |
| AC-030 / AC-032 | D1 API, O05 exact clock boundary and both production close/RSVP commit orders. Chromium, response deadline. | The shared predicate rejected equality and later timestamps. The production RSVP write rejected a deadline reached before its batch. When close committed first it blocked the RSVP. When the RSVP committed first, the old close revision failed and a refreshed close preserved the response. Automatic closure announced the change and restored focus only when closure removed the focused control. |
| AC-033 | D1 API and Chromium, explicit reopen. | A successful production reopen with a cleared deadline restored authorized RSVP saves. Refresh showed the renamed event, updated details and URL-only location from the same canonical revision. |

[API and D1 scenarios](../../tests/event-access.test.mjs) · [Chromium scenarios](../../tests/browser/event-response.spec.ts)

The races use production HTTP handlers with disposable local D1. Remote D1 race evidence remains pending for AC-011 and AC-045 under D02. P01 owns the atomic payment reset, R02/R03 own the remaining response and food editor, and P03 owns Dashboard aggregation.

The PRD §19 targets of completing RSVP in one minute and an 80% completion rate among people who start remain unmeasured. P05 owns product analytics, and D02 owns real-device coverage.

Final verification on 2026-12-14 passed lint, strict typecheck, all 71 Node tests and the production build with Node 26.7.0 and npm 11.19.0. Playwright 1.65.2 and Chromium 159.0.8154.6 passed all 58 routing scenarios. The Response reference and form were checked at 320 and 1280 px. The local report archive passed its integrity check and its SHA-256 is `f16992fc9da58bc5929220d044526086546c434e28eadbf4c9e794d797a63bf7`. The worktree stores the quality log, routing log and report in `.wrangler/r01-verification/`.
