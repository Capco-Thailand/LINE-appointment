# [Story] F01 — Scaffold the local Gathering application

**Feature ID:** F01

**Phase:** 0 — Foundation and proof of concept

**Labels:** Pending project label confirmation

**GitHub Issue:** [#3](https://github.com/Capco-Thailand/LINE-appointment/issues/3)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Low — Local scaffolding uses synthetic data and has no remote side effects.

**State:** Not Started

## Summary and objective

Give contributors a repeatable local starting point for the approved Worker and SPA stack.

## User story or requirement

A fresh checkout can install dependencies, start the local skeleton, and run the checks introduced by this ticket.

## Business or technical context

Use one Cloudflare Worker with Static Assets, React/Vite, strict TypeScript, Tailwind/shadcn, Hono, and the selected D1/Drizzle stack. Record the stack and project conventions in `docs/CODING_STANDARD.md` before scaffolding. [Technical design](../../customer-requirement/docs/TDD.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md)

## Acceptance criteria

- [ ] Given a fresh checkout, the documented install shall succeed using the committed npm lockfile.
- [ ] The local developer command shall start the React SPA and Hono Worker skeleton using the documented workflow.
- [ ] The build, lint and strict TypeScript commands shall pass against the skeleton.
- [ ] The repository shall ignore credentials and local Worker state while keeping safe configuration examples.

## Scope and out of scope

- **In scope.** Local app structure, stack record, tooling configuration, safe examples, and baseline scripts.
- **Out of scope.** Customer flows, real LINE credentials, remote resources, and deployment.

## Dependencies

None in the customer backlog.

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #2](https://github.com/Capco-Thailand/LINE-appointment/pull/2). This ticket covers the local application skeleton.

The stack is selected in D-01. Validate the supporting package and tool versions under proposed default P-01. Quality-gate enforcement lands in F05.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
