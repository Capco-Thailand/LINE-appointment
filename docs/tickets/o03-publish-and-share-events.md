# [Story] O03 — Preview, publish and share events

**Feature ID:** O03

**Phase:** 2 — Organizer

**Labels:** Pending project label confirmation

**GitHub Issue:** [#28](https://github.com/Capco-Thailand/LINE-appointment/issues/28)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — Publishing mistakes can expose a draft or issue invalid invitation links.

**State:** Not Started

## Summary and objective

Let an owner validate a draft, publish it atomically, and share its stable invitation.

## User story or requirement

As an organizer, I can preview the draft, fix missing fields, and share the link once publication succeeds.

## Business or technical context

Require the PRD’s publication fields, including restaurant and active menu when food ordering is enabled. Only authorized viewers can retrieve a previously published share link. [API proposal](../../customer-requirement/docs/API.md) · [Security guide](../../customer-requirement/docs/SECURITY.md) · [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-004 — Publishing an incomplete draft shall report missing fields while preserving DRAFT status and the absence of a share token.
- [ ] AC-005 — Successful publication shall atomically publish the event and create its unique share link.
- [ ] AC-006 — An authorized recipient opening the invitation shall reach the event within their permissions.
- [ ] The share screen shall offer a copy fallback when the LINE share picker is unavailable.
- [ ] Only the event owner shall be allowed to publish the draft.

## Scope and out of scope

- **In scope.** Owner preview, publish validation, share token issuance, share picker and copy fallback.
- **Out of scope.** Recipient RSVP implementation and real LINE device verification.

## Dependencies

[A03 Enforce ownership and shared-link access](a03-enforce-event-access.md), [O01 Create and edit event drafts](o01-create-and-edit-event-drafts.md), [O02 Manage restaurant details and event menus](o02-manage-restaurant-and-menu.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

AC-006 requires the RSVP path in R01 and real device verification in D02. O04 checks the distinct published link when a duplicate is published.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Simulate concurrent publish attempts for one draft and verify the same event has only one valid published token.

## UX handoff references

Preview, publication errors, publication success and share actions. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#organizer) · [Prototype 1](../../design/page/organizer.html#preview) · [Prototype 2](../../design/page/organizer.html#share). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
