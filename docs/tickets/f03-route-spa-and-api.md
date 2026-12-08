# [Story] F03 — Route SPA deep links and JSON API requests

**Feature ID:** F03

**Phase:** 0 — Foundation and proof of concept

**Labels:** Pending project label confirmation

**GitHub Issue:** [#7](https://github.com/Capco-Thailand/LINE-appointment/issues/7)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Routing mistakes can break event links or return incorrect API responses.

**State:** Not Started

## Summary and objective

Make direct event links work in the Worker while preserving the API response contract.

## User story or requirement

A direct navigation or refresh loads the SPA route. Requests under `/api/` are handled by Hono.

## Business or technical context

Use the same-origin Worker/SPA topology. This ticket proves the local routing boundary. D02 records staging evidence. [Technical design](../../customer-requirement/docs/TDD.md) · [API proposal](../../customer-requirement/docs/API.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-044 — A direct navigation or hard refresh at `/e/test-token` shall load the SPA route locally.
- [ ] AC-044 — `GET /api/unknown` shall return a JSON 404 with no SPA HTML.
- [ ] API errors shall include a request ID in the documented error response shape.
- [ ] API responses carrying private data shall use `Cache-Control: private, no-store`.

## Scope and out of scope

- **In scope.** Worker static asset routing, API fallback, request IDs and cache headers.
- **Out of scope.** Share token resolution, real LINE sign-in and staging deployment.

## Dependencies

[F01 Scaffold the local Gathering application](f01-scaffold-local-app.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #5](https://github.com/Capco-Thailand/LINE-appointment/pull/5). The recorded dependencies and approvals govern when work can start.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
