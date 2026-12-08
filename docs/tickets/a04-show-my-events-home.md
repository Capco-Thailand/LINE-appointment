# [Story] A04 — Show My Events for signed-in users

**Feature ID:** A04

**Phase:** 1 — Identity and access

**Labels:** Pending project label confirmation

**GitHub Issue:** [#19](https://github.com/Capco-Thailand/LINE-appointment/issues/19)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Incorrect filtering could surface events outside a user’s history.

**State:** Not Started

## Summary and objective

Give every signed-in user a Thai home screen with access to their events and event creation.

## User story or requirement

As a signed-in user, I can browse Created, Joined and Past events and see the create action.

## Business or technical context

Joined requires an actual RSVP. Created represents ownership. Past represents completed or cancelled events related to the user. Apply event access and privacy checks server-side. [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [API proposal](../../customer-requirement/docs/API.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] The Created list shall show events owned by the current user.
- [ ] The Joined list shall include events the current user responded to and exclude events they only opened.
- [ ] The Past list shall show accessible completed and cancelled events from the user’s history.
- [ ] Event cards shall show the available event summary, attendance count and the viewer’s own relevant RSVP or payment state.
- [ ] The Thai create action shall appear for every authenticated user, including participants of another event.

## Scope and out of scope

- **In scope.** Home lists, event cards, Thai states and create entry point.
- **Out of scope.** Organizer editing in O01 and lifecycle-dependent history refinements in P04.

## Dependencies

[A03 Enforce ownership and shared-link access](a03-enforce-event-access.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

O01 supplies the working create destination. P04 verifies terminal read-only behavior.

## UX handoff references

Home tabs, event cards, empty states and create entry point. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#access-and-home) · [Prototype 1](../../design/page/home.html). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
