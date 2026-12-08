# [Story] P02 — Let eligible participants report their own payment status

**Feature ID:** P02

**Phase:** 4 — Payment and shared dashboard

**Labels:** Pending project label confirmation

**GitHub Issue:** [#29](https://github.com/Capco-Thailand/LINE-appointment/issues/29)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — Cross-account writes or stale revisions can misstate payment records.

**State:** Not Started

## Summary and objective

Allow participants to report PAID or UNPAID while preserving event, ownership and revision checks.

## User story or requirement

As an eligible participant, I can toggle my own self-reported payment status from an up-to-date view.

## Business or technical context

Validate ownership, event status, eligibility and payment revision in the write. Unknown pricing never prevents an otherwise eligible user from marking paid. [Security guide](../../customer-requirement/docs/SECURITY.md) · [API proposal](../../customer-requirement/docs/API.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-019 / AC-020 — An eligible participant shall be able to mark their own response PAID or UNPAID.
- [ ] AC-021 — A response with unknown food prices shall still allow an eligible owner to mark it PAID.
- [ ] AC-028 — An organizer or another participant shall be unable to set a different user’s status.
- [ ] AC-031 — An eligible user shall still be able to change their own status while responses are CLOSED.
- [ ] A COMPLETED or CANCELLED event shall reject payment updates.
- [ ] A payment request with a stale revision shall leave the stored status unchanged and request a refresh.
- [ ] AC-039 — Disabling payment tracking shall hide payment controls and block payment updates while preserving stored history.

## Scope and out of scope

- **In scope.** Payment controls, own-status endpoint, timestamp, eligibility and stale-write handling.
- **Out of scope.** Payment processing, slips, bank integrations and organizer confirmation.

## Dependencies

[A03 Enforce ownership and shared-link access](a03-enforce-event-access.md), [O05 Enforce deadlines and event lifecycle transitions](o05-enforce-event-lifecycle.md), [P01 Reset payment status when the order obligation changes](p01-reset-payment-when-obligation-changes.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Open question: Confirm Q-07 for payment eligibility without orders and Q-04 for enable/disable behavior after responses.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Run a concurrent feature-toggle and payment request and verify the persisted write respects the flag at the mutation boundary.

## UX handoff references

Own payment status, disabled and terminal states, self-report explanation and stale recovery. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#response-and-payment) · [Prototype 1](../../design/page/response.html#payment). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
