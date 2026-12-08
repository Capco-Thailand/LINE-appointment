# [Story] D02 — Prove real LINE and remote D1 behavior on staging

**Feature ID:** D02

**Phase:** 5 — Release gates

**Labels:** Pending project label confirmation

**GitHub Issue:** [#11](https://github.com/Capco-Thailand/LINE-appointment/issues/11)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — A local-only result cannot establish device compatibility or cloud write correctness.

**State:** Not Started

## Summary and objective

Validate the MVP risk cases against its actual staged execution environment.

## User story or requirement

Release evidence covers real LIFF login and sharing, remote D1 races and rollback, and price-update fan-out at the approved load.

## Business or technical context

Test with authorized accounts and synthetic data. Record build, environment and reproducible evidence. Escalate any failure that requires a non-atomic workaround or a change to agreed product limits. [Deployment runbook](../../customer-requirement/docs/DEPLOYMENT.md) · [Database design](../../customer-requirement/docs/DATABASE.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md)

## Acceptance criteria

- [ ] AC-001 / AC-006 / AC-044 — iOS LINE, Android LINE and an external browser shall pass documented login, shared link, RSVP and refresh checks.
- [ ] AC-011 / AC-045 — Remote D1 races shall preserve both responses when space remains and reject a last-slot loser without partial records.
- [ ] AC-041 / AC-047 — Both price-versus-paid interleavings on staging shall prevent a stale paid state.
- [ ] AC-046 — An injected remote batch failure shall roll back price, payment and revision changes together.
- [ ] AC-050 — Remote storage and calculations shall use exact satang for fractional-baht prices while preserving distinct zero and unknown states.
- [ ] At the agreed event size and load, recorded price-update fan-out shall stay within the validated Worker and D1 limits.

## Scope and out of scope

- **In scope.** Real-device UAT, remote D1 capacity/atomicity/payment tests, fan-out load and performance measurements.
- **Out of scope.** Production testing, unapproved device/account use and rollout.

## Dependencies

[D01 Provision and verify approved isolated staging](d01-deploy-isolated-staging.md), [O03 Preview, publish and share events](o03-publish-and-share-events.md), [R03 Edit and save the current user’s response atomically](r03-save-and-refresh-own-response.md), [P02 Let eligible participants report their own payment status](p02-report-own-payment-status.md), [P03 Show live attendance, food and payment summaries](p03-show-shared-event-dashboard.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #5](https://github.com/Capco-Thailand/LINE-appointment/pull/5). The recorded dependencies and approvals govern when work can start.

Confirm the Q-06 workload and limits before claiming performance or fan-out acceptance. Run the staging evidence that is available early once authorized.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Repeat race cases over multiple runs and compare post-test persisted state with the expected invariant.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
