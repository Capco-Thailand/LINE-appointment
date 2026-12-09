# [Story] O01 — Create and edit event drafts

**Feature ID:** O01

**Phase:** 2 — Organizer

**Labels:** Pending project label confirmation

**GitHub Issue:** [#20](https://github.com/Capco-Thailand/LINE-appointment/issues/20)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Invalid event settings or incorrect ownership can affect later publishing and responses.

**State:** Not Started

## Summary and objective

Let any authenticated user create a Gathering event and manage its draft.

## User story or requirement

As a signed-in user, I can save a draft and return to edit the event I own.

## Business or technical context

Set the owner from the authenticated session and apply the defaults in PRD §8.3. Publishing validates its own requirements in O03. [API proposal](../../customer-requirement/docs/API.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Customer UX proposal](../../customer-requirement/docs/UX_UI.md)

## Acceptance criteria

- [ ] AC-003 — A participant of another event shall be able to create a draft whose owner is their authenticated account.
- [ ] A new event shall default to DRAFT, with additional guests, food ordering and payment tracking enabled.
- [ ] A new event shall have no response deadline or participant limit by default.
- [ ] The API shall reject ownership changes and edits by users who do not own the event.
- [ ] Saving a draft through the organizer form shall require a title, date, and time.
- [ ] The form shall show field validation errors while preserving draft values for correction.

## Scope and out of scope

- **In scope.** Draft form, event fields, settings defaults, and authorized persistence.
- **Out of scope.** Menu editing, publication, lifecycle actions, and unresolved changes to a published event after responses exist.

## Dependencies

[A03 Enforce ownership and shared-link access](a03-enforce-event-access.md), [A04 Show My Events for signed-in users](a04-show-my-events-home.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

On 2026-12-09, the requester resolved Q-01. Organizer draft saves require a title, date, and time. O04 creates duplicates with the date and time cleared, and O03 validates its own publishing requirements. Confirm Q-04 and P-09 before enabling the affected post-response configuration changes.

## UX handoff references

Create and edit screens, field validation, draft resume and feature switches. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#organizer) · [Prototype 1](../../design/page/organizer.html#draft). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
