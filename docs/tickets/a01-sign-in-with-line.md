# [Story] A01 — Sign in with LINE and resume the intended page

**Feature ID:** A01

**Phase:** 1 — Identity and access

**Labels:** Pending project label confirmation

**GitHub Issue:** [#17](https://github.com/Capco-Thailand/LINE-appointment/issues/17)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — Trusting unverified LINE identity would grant access to the wrong account.

**State:** Not Started

## Summary and objective

Let users reach Gathering from LIFF or an external browser with one stable account per LINE identity.

## User story or requirement

As a LINE user, I can sign in and return to the event I opened, or reach home when I have no event destination.

## Business or technical context

Derive identity only from server-verified LINE tokens. Use the verified subject to create or update the profile and keep raw tokens out of logs and storage. Session issuance and persistence are covered by A02. [Security guide](../../customer-requirement/docs/SECURITY.md) · [API proposal](../../customer-requirement/docs/API.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-001 — Successful verified sign-in shall return the user to a safe intended event path or to home.
- [ ] AC-002 — A repeat sign-in with the same verified subject shall reuse the existing internal account.
- [ ] The verifier shall reject an invalid, expired or wrong-channel identity token before account creation.
- [ ] A denied or failed login shall show a recoverable Thai message without exposing token or provider internals.
- [ ] A supplied off-site return path shall never become an authentication redirect.

## Scope and out of scope

- **In scope.** LIFF initialization, external login redirect, backend token verification, profile upsert, and login recovery.
- **Out of scope.** Session details in A02, group membership checks, and real-device evidence in D02.

## Dependencies

[F02 Make local D1 migrations reproducible](f02-prepare-local-d1-migrations.md), [F03 Route SPA deep links and JSON API requests](f03-route-spa-and-api.md), [F05 Set up quality checks and a local LINE mock](f05-set-up-ci-and-line-mock.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Run the profile upsert with concurrent first logins for the same verified subject and confirm a single internal account.

## UX handoff references

Login entry, consent denial, retry, and return-to-event screens. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#access-and-home) · [Prototype 1](../../design/page/access.html#signin). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
