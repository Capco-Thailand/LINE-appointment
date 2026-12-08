# [Story] D01 — Provision and verify approved isolated staging

**Feature ID:** D01

**Phase:** 5 — Release gates

**Labels:** Pending project label confirmation

**GitHub Issue:** [#10](https://github.com/Capco-Thailand/LINE-appointment/issues/10)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — Incorrect bindings or secrets could expose or modify production data.

**State:** Not Started

## Summary and objective

Make an isolated HTTPS staging deployment available for real-device and remote D1 checks.

## User story or requirement

An authorized maintainer can deploy the approved build and apply reviewed migrations to staging only.

## Business or technical context

Use environment-specific Worker, D1 and LINE settings. Staging and preview credentials cannot access production. Use synthetic staging fixtures and never record actual secrets as evidence. [Deployment runbook](../../customer-requirement/docs/DEPLOYMENT.md) · [Security guide](../../customer-requirement/docs/SECURITY.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] Given approved resources, the maintainer shall build and deploy the reviewed Worker to the designated staging environment.
- [ ] Reviewed migrations shall apply to the staging database selected in the authorized configuration.
- [ ] AC-048 — Staging and preview shall be isolated from production bindings and databases.
- [ ] A deployment targeting an unapproved environment shall fail before migrating or writing any data.
- [ ] The handover shall record nonsecret deployment identifiers, a smoke check result and the intended LINE staging configuration.

## Scope and out of scope

- **In scope.** Approved staging Worker, D1, LINE setup, migrations, deployment and isolation proof.
- **Out of scope.** Production deployment, production fixtures and unapproved account changes.

## Dependencies

[F02 Make local D1 migrations reproducible](f02-prepare-local-d1-migrations.md), [F03 Route SPA deep links and JSON API requests](f03-route-spa-and-api.md), [F05 Set up quality checks and a local LINE mock](f05-set-up-ci-and-line-mock.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #5](https://github.com/Capco-Thailand/LINE-appointment/pull/5). The recorded dependencies and approvals govern when work can start.

Open question: Obtain Q-11 approval for staging credentials, channels, domains, plan and budget. The locally testable work can continue while access is pending.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Inspect deployed binding identifiers and credential scopes to verify staging and preview lack production access. Use synthetic targets for negative tests.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
