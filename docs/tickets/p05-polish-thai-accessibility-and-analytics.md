# [Story] P05 — Verify Thai accessibility and minimize product analytics

**Feature ID:** P05

**Phase:** 4 — Payment and shared dashboard

**Labels:** Pending project label confirmation

**GitHub Issue:** [#32](https://github.com/Capco-Thailand/LINE-appointment/issues/32)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Inaccessible states or analytics payloads containing private data can harm users.

**State:** Not Started

## Summary and objective

Close usability and measurement gaps across the gathering journey before staging release checks.

## User story or requirement

Core screens offer usable Thai loading, empty and error states. Product analytics follow the approved minimal event contract.

## Business or technical context

Audit PRD §§16, 19 and 20 with the customer UX proposal and test plan. Analytics payloads exclude LINE identifiers, order details, sensitive notes, tokens and payment instructions. Keep proposed KPI targets separate from measured results. [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [Security guide](../../customer-requirement/docs/SECURITY.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] Core screens shall provide Thai loading, empty and recoverable error states wherever those states apply.
- [ ] At supported mobile widths, core actions shall remain usable without horizontal overflow.
- [ ] Keyboard focus, programmatic labels and status announcements shall pass the applicable accessibility checks.
- [ ] Captured analytics events shall use the approved event names and permitted minimal properties.
- [ ] The FR coverage audit shall link every MVP Must requirement to a ticket and its available verification evidence or explicit blocker.

## Scope and out of scope

- **In scope.** Thai UI polish, accessibility checks, minimal analytics events and MVP coverage audit.
- **Out of scope.** Post-MVP FR-031–033 and sending personal data to analytics providers.

## Dependencies

[A04 Show My Events for signed-in users](a04-show-my-events-home.md), [O04 Duplicate an owned event as an independent draft](o04-duplicate-owned-events.md), [P04 Copy current summaries and finish events with clear history](p04-copy-summaries-and-finish-events.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Confirm the privacy review in D03 before enabling production analytics that require a provider or additional approval.

## UX handoff references

Core mobile flows, Thai error and empty states, focus and status announcements. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#dashboard-and-history) · [Prototype 1](../../design/page/index.html). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
