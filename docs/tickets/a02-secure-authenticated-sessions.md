# [Story] A02 — Protect sessions and authenticated writes

**Feature ID:** A02

**Phase:** 1 — Identity and access

**Labels:** Pending project label confirmation

**GitHub Issue:** [#18](https://github.com/Capco-Thailand/LINE-appointment/issues/18)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — Broken session or CSRF handling permits unauthorized writes.

**State:** Not Started

## Summary and objective

Persist verified sign-in safely and protect every authenticated mutation.

## User story or requirement

Users can reload their session and sign out. Expired, revoked or cross-origin sessions cannot authorize writes.

## Business or technical context

Use server-side session validation and CSRF checks. The proposed expiry and cookie mechanics need the P-03 security review. Authenticated routes derive the actor from the session. [Security guide](../../customer-requirement/docs/SECURITY.md) · [API proposal](../../customer-requirement/docs/API.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md)

## Acceptance criteria

- [ ] A verified sign-in shall establish an opaque session with confidential token storage.
- [ ] An expired or revoked session shall be rejected on protected routes.
- [ ] Logout shall invalidate the server session and clear the browser cookie.
- [ ] A state-changing request with invalid CSRF or an untrusted origin shall fail before any data changes.
- [ ] Session tokens and provider credentials shall be absent from responses outside their intended channel and from application logs.

## Scope and out of scope

- **In scope.** Session issuance, validation, expiry, revocation, logout, and authenticated mutation protection.
- **Out of scope.** Event access grants, remote credentials, and persistence of raw LINE or session tokens.

## Dependencies

[A01 Sign in with LINE and resume the intended page](a01-sign-in-with-line.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

P-03 requires auth UX and security review before accepting the proposed duration and exact session contract.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Verify replay of a cookie captured before logout cannot re-open an authenticated session.

## UX handoff references

Session expiry, sign-out and authentication failure states. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#access-and-home) · [Prototype 1](../../design/page/access.html#expired). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
