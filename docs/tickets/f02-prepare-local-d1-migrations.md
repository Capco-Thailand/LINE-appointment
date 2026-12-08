# [Story] F02 — Make local D1 migrations reproducible

**Feature ID:** F02

**Phase:** 0 — Foundation and proof of concept

**Labels:** Pending project label confirmation

**GitHub Issue:** [#6](https://github.com/Capco-Thailand/LINE-appointment/issues/6)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Schema mistakes can undermine data integrity or future migrations.

**State:** Not Started

## Summary and objective

Establish a repeatable local storage setup for the MVP and its proof of concept.

## User story or requirement

A developer can apply reviewed Drizzle SQL to a disposable Worker-bound D1 database and load synthetic records.

## Business or technical context

Use the proposed model as a starting point. Preserve exact integer satang, nullable prices, UTC storage, and the one-response-per-event-and-user invariant. Defer product defaults still under discussion. [Database design](../../customer-requirement/docs/DATABASE.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] A fresh disposable D1 database shall apply the ordered migrations through Wrangler.
- [ ] Re-running the migration command against the same local database shall leave its schema and seeded data intact.
- [ ] The schema shall reject duplicate responses for the same event and user.
- [ ] The local fixture shall include distinct unknown, zero and fractional-baht prices in their exact stored representations.
- [ ] The database shall reject food orders that reference a menu item from another event.

## Scope and out of scope

- **In scope.** Local binding, reviewed migration SQL, integrity checks, synthetic fixtures and repeatability evidence.
- **Out of scope.** Remote migrations, production data and finalizing unresolved schema behavior.

## Dependencies

[F01 Scaffold the local Gathering application](f01-scaffold-local-app.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements handoff merged in [PR #5](https://github.com/Capco-Thailand/LINE-appointment/pull/5). The recorded dependencies and approvals govern when work can start.

The final treatment of incomplete drafts and retained orders depends on Q-01 and Q-02. Keep local POC records independent of those choices.

## UX handoff references

N/A. This ticket delivers infrastructure, backend, or release work.

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
