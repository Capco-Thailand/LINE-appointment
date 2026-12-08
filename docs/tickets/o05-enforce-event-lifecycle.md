# [Story] O05 — Enforce deadlines and event lifecycle transitions

**Feature ID:** O05

**Phase:** 2 — Organizer

**Labels:** Pending project label confirmation

**GitHub Issue:** [#23](https://github.com/Capco-Thailand/LINE-appointment/issues/23)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — A wrong transition can reopen closed responses or mutate terminal events.

**State:** Not Started

## Summary and objective

Keep event state, deadlines and permitted actions consistent across reads and writes.

## User story or requirement

An organizer can close, reopen, complete or cancel an owned event using the PRD’s transition rules.

## Business or technical context

Use the server clock to derive effective CLOSED at the deadline. Completed and cancelled events allow authorized read-only history and owner duplication. P04 supplies the final completion warning UX. [API proposal](../../customer-requirement/docs/API.md) · [Technical design](../../customer-requirement/docs/TDD.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-030 — Once effectively CLOSED, the API shall reject RSVP and food changes.
- [ ] AC-032 — A response write at or after the deadline shall fail before any mutation.
- [ ] AC-033 — A valid owner reopen action shall restore responses with a cleared or future deadline.
- [ ] AC-037 — Completing a CLOSED event shall make it read-only.
- [ ] AC-038 — Cancelling an eligible event shall display CANCELLED and reject subsequent edits.
- [ ] An unauthorized actor or invalid state transition shall leave the event and its responses unchanged.

## Scope and out of scope

- **In scope.** Status transitions, effective deadlines, approved CLOSED edit fields, and owner lifecycle controls.
- **Out of scope.** Payment status controls, final unpaid warning and history UX owned by P02/P04.

## Dependencies

[F04 Prove D1 atomicity and concurrency locally](f04-prove-local-d1-atomic-writes.md), [O03 Preview, publish and share events](o03-publish-and-share-events.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Open question: Confirm the CLOSED edit allowlist and what qualifies as reopening under Q-05 before enabling those edits.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Exercise a concurrent organizer close and participant response and verify the persisted result respects the effective state at the write boundary.

## UX handoff references

Manage screen, CLOSED edit controls, reopen conditions and cancel confirmation. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#organizer) · [Prototype 1](../../design/page/organizer.html#manage). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
