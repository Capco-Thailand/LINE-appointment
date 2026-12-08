# [Story] F05 — Set up quality checks and a local LINE mock

**Feature ID:** F05

**Phase:** 0 — Foundation and proof of concept

**Labels:** Pending project label confirmation

**GitHub Issue:** [#9](https://github.com/Capco-Thailand/LINE-appointment/issues/9)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — An exposed mock or weak checks can hide identity and integration defects.

**State:** Not Started

## Summary and objective

Make the local and CI checks repeatable while real LINE access is pending.

## User story or requirement

Provide a test runner and a local or test-only LINE mock seam, with a quality workflow that checks the code without access to remote app resources.

## Business or technical context

Keep provider behavior behind an adapter and make test identity supplied by synthetic fixtures. Follow the project’s local verification and staging boundaries. [Technical design](../../customer-requirement/docs/TDD.md) · [Security guide](../../customer-requirement/docs/SECURITY.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md) · [Deployment runbook](../../customer-requirement/docs/DEPLOYMENT.md)

## Acceptance criteria

- [ ] CI shall run the configured lint, typecheck, test and build checks on a pull request.
- [ ] An intentionally failing required check shall fail the quality workflow.
- [ ] A local integration test shall exercise a synthetic LINE success and failure through the adapter.
- [ ] Non-local configurations shall reject the mock identity path.
- [ ] The staging checklist shall identify real LIFF, remote D1 and isolation proofs as pending.

## Scope and out of scope

- **In scope.** Test harness, CI quality workflow, local mock adapter and staging checklist.
- **Out of scope.** GitHub administration settings, cloud provisioning and real LINE validation.

## Dependencies

[F01 Scaffold the local Gathering application](f01-scaffold-local-app.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #5](https://github.com/Capco-Thailand/LINE-appointment/pull/5). The recorded dependencies and approvals govern when work can start.

Validate proposed runner choices in P-01. Coordinate with F02–F04 as their checks become available.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
