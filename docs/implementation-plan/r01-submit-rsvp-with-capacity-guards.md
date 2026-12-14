---
title: Submit an RSVP within event capacity
type: feature
ticket: r01-submit-rsvp-with-capacity-guards
created: '2026-12-14'
status: draft
baseline_revision: 291fc00beecac930f50de641a0e70d4edee01aa9
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/UX_THEME_FOUNDATION.md, docs/TESTING_STANDARD.md, foundation/docs/ENGINEERING_GUARDRAILS.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, customer-requirement/docs/API.md, customer-requirement/docs/DATABASE.md, customer-requirement/docs/DECISIONS.md, customer-requirement/docs/TEST_PLAN.md]
---

**Ticket:** docs/tickets/r01-submit-rsvp-with-capacity-guards.md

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

- [ ] Red then Green for `node --test --test-name-pattern='R01 RSVP|R01 access' tests/event-access.test.mjs`. Expect missing endpoint. Verify own-only reads, protected-field denial, all statuses, guest rules, idempotent repeated save, timestamps, and summary filtering.
- [ ] Red then Green for `node --test --test-name-pattern='R01 capacity|R01 deadline|R01 payment' tests/event-access.test.mjs`. Verify both fit and last-seat races, same-account conflicts, safe totals, rollback, actor exclusion, O05 close/reopen and exact deadline, Q-02 confirmation and the P01 gate. Use production HTTP handlers with disposable D1.
- [ ] Red then Green for `npm run test:routing -- --grep R01`. Expect the form to be absent. Verify signed-in RSVP, keyboard controls, saved state, guest and capacity feedback, closure/reopen, protected access, and relevant Q-02 handling.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Use the approved Response prototype for the attendee form and Thai status labels. Keep pending edits separate from the current value on a conflict. Surface all current limits and use the status message or first invalid field as the focus target.

## Verification

Run `npm run check` and `npm run test:routing`. Record per-criterion evidence and archive the HTML report with app and reference screenshots at 320 and 1280 px. Record that the local disposable D1 race does not establish remote D1 behavior for AC-045. A merge to main triggers the configured staging migration/deployment workflow and needs the applicable deployment authorization.
