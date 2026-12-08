# [Story] R01 — Submit an RSVP within event capacity

**Feature ID:** R01

**Phase:** 3 — Participant

**Labels:** Pending project label confirmation

**GitHub Issue:** [#24](https://github.com/Capco-Thailand/LINE-appointment/issues/24)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — Concurrency or access failures can overbook events or lose a participant response.

**State:** Not Started

## Summary and objective

Let authorized participants submit their own attendance and guest count while the event accepts responses.

## User story or requirement

As an authorized participant, I can choose GOING, MAYBE or NOT_GOING and see whether my response was saved.

## Business or technical context

Capacity counts GOING people, including the respondent. Recalculate against current persisted state inside the write, excluding the actor’s previous count on updates. Keep derived totals available for P03. [Database design](../../customer-requirement/docs/DATABASE.md) · [API proposal](../../customer-requirement/docs/API.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] A GOING RSVP shall store a positive whole-number headcount including the respondent, within the response limit.
- [ ] When guests are disabled, a GOING RSVP shall accept a headcount of exactly one.
- [ ] AC-011 — Simultaneous distinct-account RSVPs shall both persist when their combined count fits.
- [ ] AC-012 — Re-submitting shall update the existing response for the event and user.
- [ ] AC-013 — A request by another user shall fail without changing the response.
- [ ] AC-014 — Responses of two and three people shall contribute five people across two GOING accounts.
- [ ] AC-015 / AC-045 — Requests that exceed capacity shall fail without partial response or order data.
- [ ] AC-029 — A NOT_GOING response shall contribute zero people, food quantities and payment counts to summaries.
- [ ] AC-030 / AC-032 — A response submitted when closed or at the deadline shall be rejected.
- [ ] AC-033 — A valid reopen shall restore the authorized participant’s ability to respond.

## Scope and out of scope

- **In scope.** Event detail and RSVP inputs, guest rules, capacity and lifecycle guards, and persisted response outcomes.
- **Out of scope.** Food editing details, payment UI, and retention behavior pending product approval.

## Dependencies

[F04 Prove D1 atomicity and concurrency locally](f04-prove-local-d1-atomic-writes.md), [A03 Enforce ownership and shared-link access](a03-enforce-event-access.md), [O05 Enforce deadlines and event lifecycle transitions](o05-enforce-event-lifecycle.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Open question: Confirm Q-02 before clearing orders when leaving GOING. P01 owns the atomic payment reset before exposing affected writes with tracking enabled.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Change the same user’s headcount at capacity and verify the calculation counts their previous response only once.

## UX handoff references

Event detail, RSVP, headcount, closed state and capacity feedback. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#response-and-payment) · [Prototype 1](../../design/page/response.html#response-form). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
