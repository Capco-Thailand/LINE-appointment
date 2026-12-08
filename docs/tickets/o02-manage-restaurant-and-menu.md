# [Story] O02 — Manage restaurant details and event menus

**Feature ID:** O02

**Phase:** 2 — Organizer

**Labels:** Pending project label confirmation

**GitHub Issue:** [#21](https://github.com/Capco-Thailand/LINE-appointment/issues/21)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Incorrect price or menu history handling can corrupt order totals.

**State:** Not Started

## Summary and objective

Let the event owner prepare restaurant details and an event-specific menu with optional prices.

## User story or requirement

As an organizer, I can add, edit and disable menu items under the event’s lifecycle permissions.

## Business or technical context

Persist precise prices using integer satang. Preserve previously ordered items when disabled. Published price changes affecting payment require P01’s atomic path before exposure. [Database design](../../customer-requirement/docs/DATABASE.md) · [API proposal](../../customer-requirement/docs/API.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-007 — An owner shall be able to save a menu item with an unknown price.
- [ ] AC-008 — A zero-priced item shall display zero baht and remain distinguishable from an unknown price.
- [ ] AC-040 — Disabling an ordered item shall preserve its historical orders.
- [ ] The API shall reject menu changes by a non-owner or changes referencing a different event’s item.
- [ ] The owner shall be able to save event-specific restaurant details subject to the event’s edit permissions.

## Scope and out of scope

- **In scope.** Event restaurant fields, menu item add/edit/disable, exact price validation and historical order preservation.
- **Out of scope.** Restaurant master data, destructive deletion of ordered items, payment reset implementation and images.

## Dependencies

[O01 Create and edit event drafts](o01-create-and-edit-event-drafts.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Gate published price changes that affect payment until P01 is integrated. The expected behavior for editing existing inactive quantities is tracked in Q-03 and R02.

## UX handoff references

Restaurant and menu editing, disable confirmation, and missing versus zero price display. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#organizer) · [Prototype 1](../../design/page/organizer.html#menu). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
