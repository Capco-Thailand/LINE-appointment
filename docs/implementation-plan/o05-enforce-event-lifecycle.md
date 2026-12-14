---
title: Enforce deadlines and event lifecycle transitions
type: feature
ticket: o05-enforce-event-lifecycle
created: '2026-12-14'
status: built
baseline_revision: 5f72ea4c927d6abf20a6cd1e26f12813789019cb
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/UX_THEME_FOUNDATION.md, docs/TESTING_STANDARD.md, foundation/docs/ENGINEERING_GUARDRAILS.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/organizer.html, customer-requirement/docs/API.md, customer-requirement/docs/DECISIONS.md, customer-requirement/docs/TEST_PLAN.md]
---

**Ticket:** docs/tickets/o05-enforce-event-lifecycle.md

**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/23#issuecomment-7686165559

<frozen-after-approval reason="human-owned intent">

## Intent

**Traces:** AC-030, AC-032, AC-033, AC-037, AC-038, PRD §11, BR-024, BR-026.

Owners can close, reopen, complete or cancel their appointments. All readers and writes use the same effective deadline and terminal read-only rules.

## Boundaries & Constraints

**Always:** Use stored ownership, the authenticated session, exact Origin/CSRF, and the event revision shown to the owner. Check eligibility in the same D1 write as the status/revision change. Treat a published event as effectively CLOSED when the server clock reaches its deadline, including equality. Reopen requires an explicit owner action with a cleared or strictly future deadline. General edits cannot reopen an event as a side effect. Completing or cancelling preserves existing responses, orders, payments, and authorized history. Retain the existing A03 invite and O04 duplication rules.

**Q-05, approved 2026-12-14:** CLOSED permits edits to title, description, event date/time, location name and URL, restaurant contact, and response deadline. Keep menu, price and response-affecting configuration locked. A limited edit of an effectively CLOSED event persists stored CLOSED atomically, even if the deadline is cleared or moved to the future. Only the explicit reopen action restores PUBLISHED status.

**Later tickets:** R01 and R02 own participant response and food endpoints. O05 provides and tests the common D1 open-response predicate and a race between the production close route and a guarded synthetic response transaction. Full participant HTTP acceptance remains with the owning endpoints. P02/P04 own payment actions and final unpaid warning/history UX.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Owner closes a published open event, or its deadline is reached | Organizer and authorized participants see CLOSED. The response/open predicate rejects writes at or after the deadline. |
| Owner explicitly reopens an effectively CLOSED event | A cleared or future deadline schedules or allows responses, and the event becomes PUBLISHED. A deadline equal to or before the write clock fails. |
| Owner completes a CLOSED event or cancels a DRAFT, PUBLISHED or CLOSED event | Terminal state and timestamp are committed once. Event and menu edits are denied afterward. Existing authorized history and owner duplication are available. |
| Non-owner, stale revision, invalid transition, revoked session, or close wins a response race | No unauthorized changes or partial responses. Conflict and validation messages let the owner reload and review the current state. |
| Owner manages an event in Thai | The page reflects its effective status, shows only applicable actions, and uses explicit cancel confirmation and accessible feedback. |

</frozen-after-approval>

## Code Map

- Reuse A03/O02/O03 canonical access, session checks, event revisions, and existing effective state in `src/server/events.ts`. Share the SQL deadline predicate between production lifecycle/menu gates and the response guard for R01/R02. Use one conditional D1 update with write-time session, owner, revision and state predicates. Reuse the existing schema.
- Implement the documented `POST /api/events/:id/{close,reopen,complete,cancel}` routes, plus approved limited edits through the event PATCH route. Use strict payload allowlists. Reuse the Bangkok date input/display format from O01 and O03.
- Add an owner management route from canonical details with a safe LINE return path. Reuse Thai form controls and the Organizer manage reference. Verify terminal state for an authorized participant with no lifecycle actions.

## Tasks & Acceptance

- [x] Red then Green for `node --test --test-name-pattern='O05 lifecycle|O05 CLOSED' tests/event-access.test.mjs`. Expect missing lifecycle routes or missing approved edit behavior. Verify all transitions, authorization, stale revisions, timestamp persistence, and unchanged response history.
- [x] Red then Green for `node --test --test-name-pattern='O05 deadline|O05 race' tests/event-access.test.mjs`. Expect the write-time guard or race behavior to be absent. Use disposable D1 for before/equal/after, both serialized outcomes, and the reopen boundary. Document participant endpoints that remain unavailable.
- [x] Red then Green for `npm run test:routing -- --grep O05`. Expect the manage link or controls to be absent. Verify owner actions, field validation and recovery, cancel confirmation, automatic closure visibility, reopening and terminal read-only behavior.

## Implementation Notes

- The lifecycle routes and the CLOSED details edit update the event once in D1. The statement checks the session, owner, revision and effective state. The SQLite statement clock supplies the lifecycle update timestamp and the terminal timestamp when applicable.
- The shared D1 predicate allows response writes only while PUBLISHED with a cleared deadline or a deadline strictly after the write clock. The organizer menu and restaurant gates use the same predicate for published events. A CLOSED details save persists CLOSED even when it clears or extends the deadline.
- Canonical details link owners to the Thai status screen. It uses the existing Bangkok converters and announces save results and conflicts. Conflict recovery keeps meaningful edits and shows newly saved facts. The canonical and management screens refresh at the recorded deadline to display the server's effective status.

## Plan Change Log

## Review Triage Log

| Review finding | Verdict and action |
| --- | --- |
| Conflict recovery could hide the saved value when both tabs edited the same field | Medium. Fixed by showing the latest saved value beside the retained input and including it in the accessible description. |
| Closure refresh used the device wall clock | Medium. A server snapshot schedules the relative timer. Chromium passed with a device clock set years behind. |
| A late action response could overwrite a newer observed revision | Medium. The screen rejects older revisions. Chromium held the close response until the screen showed a newer cancellation. |
| Cancellation coverage omitted preserved orders, responses, payments and grants | Covered by production cancellation against disposable D1, comparing responses, orders, payments, and the existing grant before and after. |

## Design Notes

Use the Thai lifecycle names and show only permitted owner actions. Keep the deadline and reopening controls distinct, explain cancellation before confirmation, and return focus to status or validation after a mutation.

## Verification

Run `npm run check` and `npm run test:routing`. Record per-criterion evidence and archive the full Chromium HTML report with current and Organizer-reference screenshots at 320 and 1280 px. Report separately anything that requires the live participant endpoints.


### Test-first results

| Command | Before implementation | After implementation |
| --- | --- | --- |
| `node --test --test-name-pattern='O05 lifecycle\|O05 CLOSED' tests/event-access.test.mjs` | Lifecycle routes returned 404 and the event PATCH returned 409 for every CLOSED edit. | Both scenarios passed in disposable D1. |
| `node --test --test-name-pattern='O05 deadline\|O05 race' tests/event-access.test.mjs` | The shared D1 guard was absent. | Both scenarios passed in disposable D1. |
| `npm run test:routing -- --grep O05` | The link, effective status and LINE return path were missing. | All three Chromium scenarios passed. [Focused run](../../.wrangler/o05-verification/browser-focused-green.txt) |
| `npm run test:routing -- --grep 'O05 AC-030'` | A whitespace-only title edit survived a stale reload and covered the latest title. | The full O05 browser run passed after the field comparison used the submitted value. [Regression red](../../.wrangler/o05-verification/browser-stale-red.txt) |

### Acceptance evidence

| Criterion | Layer and scenario | Observed result and coverage |
| --- | --- | --- |
| AC-030 | D1 integration, O05 race and CLOSED. Chromium, owner close and automatic closure. | When close won, D1 rejected the synthetic response transaction and persisted neither its response nor its order. When the response committed first, both rows survived closure. The owner and an authorized participant could read CLOSED. Participant HTTP coverage remains with R01/R02. |
| AC-032 | D1 integration, O05 deadline. Chromium, deadline closure. | The guard admitted the millisecond before the deadline and denied equality and the following millisecond. The browser refreshed an open event to CLOSED and removed its close control. Participant HTTP coverage remains with R01/R02. |
| AC-033 | API/D1 integration, O05 lifecycle and deadline. Chromium, explicit reopen. | A cleared or future deadline successfully reopened CLOSED. Invalid or expired deadlines were rejected, including a deadline reached before the D1 write. A details edit that cleared or extended the deadline kept the event CLOSED. A participant HTTP save after reopening remains with R01/R02. |
| AC-037 | API/D1 integration, O05 lifecycle. Chromium, owner completion. | Completing CLOSED wrote one timestamp. Repeated transitions and event, restaurant and menu edits were denied. The participant's grant, response, order and payment values remained intact. Owner duplication remained available. |
| AC-038 | API/D1 integration, O05 lifecycle and A03 forwarded cancellation. Chromium, owner confirmation, draft cancellation and authorized participant history. | Cancelling DRAFT, PUBLISHED or CLOSED wrote CANCELLED with one timestamp. Later edits were denied. A valid previously published invitation continued to show read-only cancellation and hid participant management controls. |
| Unauthorized action, invalid transition and Q-05 field boundaries | API/D1 integration, O05 lifecycle, CLOSED and deadline. Chromium, stale values and manage deep links. | Missing and revoked sessions, incorrect Origin and CSRF, non-owners, stale revisions and invalid transitions were denied. The approved detail fields were editable in CLOSED. Menu, price and response settings stayed locked. LINE sign-in returned the owner to the verified manage path. |

[API and D1 scenarios](../../tests/event-access.test.mjs) · [Chromium scenarios](../../tests/browser/event-lifecycle.spec.ts)

On 2026-12-14, verification used Node 26.7.0, npm 11.19.0, Chromium 159.0.8154.6, synthetic LINE identities and disposable local D1. The checkout was `ab65f95c850f9bc816497abc9ac5e69410bd92b0` with the O05 changes applied. Lint, strict typechecking, all 64 Node tests and the production build passed. [Quality gate](../../.wrangler/o05-verification/quality-final.txt)

The complete routing run passed 55 scenarios in 22.1 seconds. [Routing run](../../.wrangler/o05-verification/routing-final.txt)

Reviewed the current PUBLISHED and CLOSED states beside the Organizer reference at 320 and 1280 px. The Thai labels and controls fit at both widths. The action targets measured at least 44 px and keyboard activation moved focus to the updated status or validation. The archive passed its integrity check and contains 131 PNGs. Its SHA-256 is `ec42cd2d64b1f284ded4cb4d232fa279a3053431c66fcb37394e79f4fe606a41`. [HTML report](../../playwright-report/index.html) · [Complete report archive](../../.wrangler/o05-verification/gathering-o05-browser-report-20261214-final.zip)

R01/R02 still need to verify RSVP and food changes through the participant HTTP endpoints at and after closure, against both close/response orders and after reopening. P02/P04 own payment actions, the final unpaid completion warning and the history UX.
