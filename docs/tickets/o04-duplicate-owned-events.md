# [Story] O04 — Duplicate an owned event as an independent draft

**Feature ID:** O04

**Phase:** 2 — Organizer

**Labels:** Pending project label confirmation

**GitHub Issue:** [#22](https://github.com/Capco-Thailand/LINE-appointment/issues/22)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Copy mistakes can expose historical responses or couple two events.

**State:** Not Started

## Summary and objective

Help organizers reuse event details and menus without carrying attendance or payment data into the new event.

## User story or requirement

As an organizer, I can duplicate an event I own and edit the copy independently.

## Business or technical context

The new event is a DRAFT. The actor comes from the session. Copy the settings and menu from a consistent snapshot under the Phase 0 atomic-write rules. [Database design](../../customer-requirement/docs/DATABASE.md) · [API proposal](../../customer-requirement/docs/API.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-034 — Duplicating an owned event shall copy its allowed details, restaurant, settings and menus into a new draft.
- [ ] The new draft shall contain no event date, deadline, share token, history, responses, orders or payment state.
- [ ] AC-035 — Editing the duplicate or its menu shall leave the original event and menu unchanged.
- [ ] AC-043 — The duplicated draft shall have a new event ID.
- [ ] AC-043 — Publishing the duplicate shall issue a share link distinct from the original.
- [ ] A non-owner shall be unable to duplicate another user’s event.

## Scope and out of scope

- **In scope.** Owner-only duplication with fresh identities and isolated edits.
- **Out of scope.** Copying participant data, silent publication and creating a draft share link.

## Dependencies

[F04 Prove D1 atomicity and concurrency locally](f04-prove-local-d1-atomic-writes.md), [O03 Preview, publish and share events](o03-publish-and-share-events.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

## UX handoff references

Duplicate action, resulting draft and required new date/time. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#organizer) · [Prototype 1](../../design/page/organizer.html#duplicate). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
