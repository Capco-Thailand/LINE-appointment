# [Story] A03 — Enforce ownership and shared-link access

**Feature ID:** A03

**Phase:** 1 — Identity and access

**Labels:** Pending project label confirmation

**GitHub Issue:** [#27](https://github.com/Capco-Thailand/LINE-appointment/issues/27)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — One access-control error can expose an unrelated event or participant data.

**State:** Not Started

## Summary and objective

Apply event-level permissions consistently to shared links and canonical event routes.

## User story or requirement

As an authenticated user with an eligible invitation, I can open the event within my permissions.

## Business or technical context

One organizer owns each event. Valid link access does not imply LINE group membership or an RSVP. Protect drafts, dashboard data and private notes on the server. [Security guide](../../customer-requirement/docs/SECURITY.md) · [API proposal](../../customer-requirement/docs/API.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md)

## Acceptance criteria

- [ ] AC-042 — A signed-in outsider guessing an event ID shall receive no event or dashboard data.
- [ ] An authenticated eligible link holder shall reach the authorized event route without submitting an RSVP.
- [ ] A non-owner shall receive no draft content through a guessed ID or link.
- [ ] Event config and ownership decisions shall derive from the authenticated actor and the stored event owner.
- [ ] Responses and logs shall omit raw invitation tokens where the established routing contract does not require them.

## Scope and out of scope

- **In scope.** Ownership checks, invitation resolution, canonical access, and leak prevention.
- **Out of scope.** Invite-only membership, revocation features and automatic group membership checks.

## Dependencies

[A02 Protect sessions and authenticated writes](a02-secure-authenticated-sessions.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Open question: Confirm access duration and forwarding under P-04, plus the newly forwarded cancelled-event case in Q-08, before enabling those paths.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Verify token resolution for one event cannot confer access to a different event.

## UX handoff references

Shared-link entry and invalid or inaccessible event states. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#access-and-home) · [Prototype 1](../../design/page/access.html#unavailable). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
