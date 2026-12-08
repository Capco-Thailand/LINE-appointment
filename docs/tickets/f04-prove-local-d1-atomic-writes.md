# [Story] F04 — Prove D1 atomicity and concurrency locally

**Feature ID:** F04

**Phase:** 0 — Foundation and proof of concept

**Labels:** Pending project label confirmation

**GitHub Issue:** [#8](https://github.com/Capco-Thailand/LINE-appointment/issues/8)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — An unproven write design can lose responses, overbook events or preserve stale payment status.

**State:** Not Started

## Summary and objective

Prove the critical D1 invariants on disposable local D1 before dependent mutations proceed.

## User story or requirement

The Worker’s candidate design must keep RSVP, price and payment updates consistent under races and injected failure.

## Business or technical context

Use synthetic records and observable before/after database state. The event-wide revision approach in P-02 is a proposal. A failure blocks dependent mutation design until a revised approach passes. [Database design](../../customer-requirement/docs/DATABASE.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-011 — Concurrent distinct-user submissions with capacity remaining shall both persist without overwriting each other.
- [ ] AC-045 — When two callers race for the final slot, exactly one shall succeed, with no partial records for the losing request.
- [ ] AC-046 — An injected batch failure after the price write shall roll back price, payment status, and revisions together.
- [ ] AC-046 — A successful retry against current state shall commit the price and affected payment changes together.
- [ ] AC-047 — A payment update using a stale payment revision shall be rejected without changing payment state.
- [ ] AC-050 — Local storage and calculations shall distinguish null, zero and fractional-baht prices using exact satang.

## Scope and out of scope

- **In scope.** Local concurrency tests, batch fault injection, price/payment revision checks, and evidence in the project progress log.
- **Out of scope.** Production mutation endpoints, remote D1 proof, and weakening atomicity to bypass a failed experiment.

## Dependencies

[F02 Make local D1 migrations reproducible](f02-prepare-local-d1-migrations.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #5](https://github.com/Capco-Thailand/LINE-appointment/pull/5). The recorded dependencies and approvals govern when work can start.

P-02 remains subject to local proof here and remote proof in D02.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Repeat with a falsified pre-write guard and verify the entire database snapshot, including transient guard rows.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
