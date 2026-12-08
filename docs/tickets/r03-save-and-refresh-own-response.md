# [Story] R03 — Edit and save the current user’s response atomically

**Feature ID:** R03

**Phase:** 3 — Participant

**Labels:** Pending project label confirmation

**GitHub Issue:** [#33](https://github.com/Capco-Thailand/LINE-appointment/issues/33)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — A partial or stale save can lose orders or overwrite another response.

**State:** Not Started

## Summary and objective

Give participants a reliable review, edit and save flow with safe recovery from conflicts.

## User story or requirement

As a participant, I can review my existing response, save a change once, and see the resulting state.

## Business or technical context

Commit the response and its associated orders as one operation. Use the persisted response for success feedback. Preserve the local form on recoverable conflict. [Database design](../../customer-requirement/docs/DATABASE.md) · [API proposal](../../customer-requirement/docs/API.md) · [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-012 — Resubmitting a response shall update one record and retain its original submission timestamp.
- [ ] A successful edit shall advance the last-updated timestamp and return the persisted response.
- [ ] AC-013 — An attempt to edit another user’s response shall leave that response unchanged.
- [ ] A failed save shall leave both response and order records unchanged.
- [ ] A stale edit shall prompt the participant to refresh while keeping their unsaved input available for review.
- [ ] After a successful save, the app shall refresh the visible response and any available dashboard data.

## Scope and out of scope

- **In scope.** Own-response read and edit, atomic save, duplicate submissions, conflict recovery and refresh.
- **Out of scope.** The shared dashboard implementation and payment reset preview owned by P03 and P01.

## Dependencies

[F04 Prove D1 atomicity and concurrency locally](f04-prove-local-d1-atomic-writes.md), [R01 Submit an RSVP within event capacity](r01-submit-rsvp-with-capacity-guards.md), [R02 Select food and see exact or partial totals](r02-order-food-with-exact-totals.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

P01 must be integrated before exposing order mutations that affect payment obligations under enabled payment tracking.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Submit duplicate requests while an edit is in flight and verify the event contains one matching response with its corresponding order set.

## UX handoff references

Own response summary, edit, save confirmation and conflict recovery. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#response-and-payment) · [Prototype 1](../../design/page/response.html#saved-response). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
