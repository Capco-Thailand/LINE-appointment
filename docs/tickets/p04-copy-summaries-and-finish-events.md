# [Story] P04 — Copy current summaries and finish events with clear history

**Feature ID:** P04

**Phase:** 4 — Payment and shared dashboard

**Labels:** Pending project label confirmation

**GitHub Issue:** [#31](https://github.com/Capco-Thailand/LINE-appointment/issues/31)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Snapshot or privacy mistakes can put restricted data in copied text or allow edits to terminal records.

**State:** Not Started

## Summary and objective

Give event viewers copyable summaries and let organizers finish gatherings with a clear read-only record.

## User story or requirement

An authorized viewer can copy a permitted summary. An organizer can confirm completion despite unpaid GOING responses.

## Business or technical context

Generate the summary from current server-authorized data at the time of copy. Apply the same note restrictions to exports and list views. O05 owns the lifecycle transition rules. [API proposal](../../customer-requirement/docs/API.md) · [Security guide](../../customer-requirement/docs/SECURITY.md) · [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-036 — An authorized viewer shall be able to copy current event, participant, food or available payment summaries.
- [ ] Copied text shall omit restricted notes and personal data, even when those details are visible on screen to the person copying.
- [ ] Completing an event with unpaid GOING responses shall show a warning and allow the organizer to confirm.
- [ ] AC-037 — The completed event shall open in read-only history.
- [ ] AC-038 — A cancelled event shall display CANCELLED and offer no editing controls.
- [ ] A disabled payment section shall have no payment summary copy action.

## Scope and out of scope

- **In scope.** Thai copy text, clipboard interaction, unpaid completion warning, cancelled and completed history views.
- **Out of scope.** Sending automatic LINE messages, changing lifecycle rules, and blocking completion until everyone pays.

## Dependencies

[A04 Show My Events for signed-in users](a04-show-my-events-home.md), [O05 Enforce deadlines and event lifecycle transitions](o05-enforce-event-lifecycle.md), [P03 Show live attendance, food and payment summaries](p03-show-shared-event-dashboard.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

## UX handoff references

Copy actions, completion warning, cancelled view and history. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#dashboard-and-history) · [Prototype 1](../../design/page/dashboard.html#copy-preview) · [Prototype 2](../../design/page/organizer.html#manage) · [Prototype 3](../../design/page/home.html#past). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
