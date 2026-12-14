---
title: Enforce deadlines and event lifecycle transitions
type: feature
ticket: o05-enforce-event-lifecycle
created: '2026-12-14'
status: draft
baseline_revision: 5f72ea4c927d6abf20a6cd1e26f12813789019cb
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/UX_THEME_FOUNDATION.md, docs/TESTING_STANDARD.md, foundation/docs/ENGINEERING_GUARDRAILS.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/organizer.html, customer-requirement/docs/API.md, customer-requirement/docs/DECISIONS.md, customer-requirement/docs/TEST_PLAN.md]
---

**Ticket:** docs/tickets/o05-enforce-event-lifecycle.md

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

- [ ] Red then Green for `node --test --test-name-pattern='O05 lifecycle|O05 CLOSED' tests/event-access.test.mjs`. Expect missing lifecycle routes or missing approved edit behavior. Verify all transitions, authorization, stale revisions, timestamp persistence, and unchanged response history.
- [ ] Red then Green for `node --test --test-name-pattern='O05 deadline|O05 race' tests/event-access.test.mjs`. Expect the write-time guard or race behavior to be absent. Use disposable D1 for before/equal/after, both serialized outcomes, and the reopen boundary. Document participant endpoints that remain unavailable.
- [ ] Red then Green for `npm run test:routing -- --grep O05`. Expect the manage link or controls to be absent. Verify owner actions, field validation and recovery, cancel confirmation, automatic closure visibility, reopening and terminal read-only behavior.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Use the Thai lifecycle names and show only permitted owner actions. Keep the deadline and reopening controls distinct, explain cancellation before confirmation, and return focus to status or validation after a mutation.

## Verification

Run `npm run check` and `npm run test:routing`. Record per-criterion evidence and archive the full Chromium HTML report with current and Organizer-reference screenshots at 320 and 1280 px. Report separately anything that requires the live participant endpoints.
