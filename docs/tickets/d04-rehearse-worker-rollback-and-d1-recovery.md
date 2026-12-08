# [Story] D04 — Rehearse Worker rollback and D1 recovery on staging

**Feature ID:** D04

**Phase:** 5 — Release gates

**Labels:** Pending project label confirmation

**GitHub Issue:** [#13](https://github.com/Capco-Thailand/LINE-appointment/issues/13)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — A restore can discard data or leave the Worker incompatible with its schema.

**State:** Not Started

## Summary and objective

Demonstrate recovery against the approved recovery targets before rollout.

## User story or requirement

An authorized maintainer can restore compatible Worker code and staged D1 data, then verify the app’s integrity.

## Business or technical context

Treat Worker rollback and D1 recovery as separate operations. Record the recovery bookmark, potential write-loss window, compatible versions and evidence. Rehearse using synthetic staging data. [Deployment runbook](../../customer-requirement/docs/DEPLOYMENT.md) · [Database design](../../customer-requirement/docs/DATABASE.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-049 — A staging Worker rollback shall restore a compatible application version.
- [ ] AC-049 — A staging D1 restore shall recover the agreed checkpoint and pass integrity checks.
- [ ] The drill shall document the observed recovery time and write-loss window against the approved targets.
- [ ] Post-recovery smoke checks shall cover authentication, event creation, RSVP and dashboard consistency.
- [ ] If integrity or smoke checks fail, the runbook shall keep the environment paused until the result is resolved.

## Scope and out of scope

- **In scope.** Authorized staged rollback and restore, checkpoint and timing evidence, integrity checks and recovery smoke test.
- **Out of scope.** Production rollback, production restore and use of real customer records.

## Dependencies

[D01 Provision and verify approved isolated staging](d01-deploy-isolated-staging.md), [D02 Prove real LINE and remote D1 behavior on staging](d02-verify-real-line-and-remote-d1.md), [D03 Approve security, privacy and operating requirements](d03-approve-security-privacy-and-operations.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #5](https://github.com/Capco-Thailand/LINE-appointment/pull/5). The recorded dependencies and approvals govern when work can start.

D03 must record approved Q-10 targets and responsibilities before running the drill.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Verify recovered foreign keys, unique response counts, price representation and status consistency before allowing writes.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
