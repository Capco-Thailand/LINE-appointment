---
title: Prove D1 atomicity and concurrency locally
type: feature
ticket: f04-prove-local-d1-atomic-writes
created: '2026-12-09'
status: built
baseline_revision: 48c0b79bc18d3166119aa590692bcb9bd855ddb3
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/DATABASE.md
  - customer-requirement/docs/TEST_PLAN.md
---

**Ticket:** docs/tickets/f04-prove-local-d1-atomic-writes.md

<frozen-after-approval reason="human-owned intent">

## Intent

Prove the RSVP capacity guard, atomic price and payment mutation, and payment revision guard with concurrent requests and fault injection against disposable local D1. Use the result to decide whether the proposed design can advance to dependent mutations and D02 staging verification.

## Boundaries & Constraints

Use synthetic rows and a test-only Worker entry with an isolated D1 binding. Apply the accepted F02 migrations with Wrangler and add the proof's guard table through a reviewed migration. Keep the proof's request handlers and fault controls in the test harness. Each mutation and its revision changes use one D1 batch. Keep equality at the deadline closed. Record a before/after snapshot of affected rows and guard count. A failure blocks downstream mutation design.

## I/O & Edge-Case Matrix

| Trace | Scenario | Expected durable outcome |
| --- | --- | --- |
| AC-011 | Two different responders submit concurrently and both fit. | Both responses persist with distinct owners. The event revision advances twice. |
| AC-045 | Two different responders race for the final seat. | Exactly one commits. Capacity remains valid and the losing request leaves no row or revision change. |
| AC-046 | A synthetic constraint failure runs after the price, payment, and revision writes. | The batch rolls back all business and guard rows. An explicit retry against current state commits the changes together. |
| AC-046 | Submit a deliberately falsified pre-write guard. | The full snapshot, including guard rows, is identical before and after. |
| AC-047 | Use a stale payment revision after a price change. | Rejection leaves the paid flag, payment revision, and event revision unchanged. |
| AC-050 | Calculate with null, zero, and 8050 satang. | Unknown price is tracked separately; zero stays known; fractional baht totals remain exact. |

</frozen-after-approval>

**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/8#issuecomment-7539863718

## Code Map

- `migrations/` and `src/server/db/schema.ts` own the local storage shape.
- `tests/d1.test.mjs` provides the established disposable Wrangler migration pattern.
- Put the proof Worker, fixture configuration and scenarios in `tests/support/d1-poc/` and its Node test in `tests/d1-atomicity.test.mjs`.
- Record outcomes in this plan and link them from the Issue handover.

## Tasks & Acceptance

1. Start a test-only Worker with a disposable local D1 binding. In `tests/d1-atomicity.test.mjs`, assert that concurrent distinct users both persist when capacity permits and exactly one wins the last seat. Red is a missing handler or incorrect durable count. Implement the guarded batch and reread durable rows. Evaluate current capacity at write time for independent first replies and increment the event revision on every successful mutation.
2. At the test Worker's price operation, force an error after attempted writes and separately falsify the pre-write guard. Capture the complete before/after state. Red is a surviving change, guard row, or failed valid retry. Green requires exact rollback and a successful explicit retry using current revisions.
3. At the payment operation, use an old payment revision after the price update. Red is an accepted stale request or changed state. Green is a rejected write with the full snapshot unchanged.
4. Through the fixture snapshot and the price calculation used in the proof, assert null, zero, and integer satang behavior. Red is a conflated value or inexact total. Green confirms the stored and calculated values.
5. Repeat the race against fresh fixture state and verify the guard table has no residual rows. Record local evidence for each criterion. Keep D02 remote proof pending.

## Implementation Notes

- Wrangler applies the accepted F02 migrations and the generated [guard migration](../../migrations/0002_mutation_guards.sql) to disposable D1 state. The Drizzle snapshot adds one table with a primary key and a named `CHECK(ok = 1)` constraint. An upgrade of seeded F02 state preserved every business row and started with zero guard rows.
- The [test Worker](../../tests/support/d1-poc/worker.mjs) releases both RSVP requests at a shared time and measures how many D1 batches were submitted before the first settled. Each request then checks current capacity inside its own batch. Price checks the observed event revision, and payment checks the observed payment revision. Each successful write increments the event revision and deletes its guard in the same batch. [D1 batch API](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)
- The [integration test](../../tests/d1-atomicity.test.mjs) reads complete snapshots of the event, menu, responses, orders, and guard rows with their count. It uses an isolated configuration, synthetic fixtures, and a fixed clock for the deadline boundary. The test stops its Worker and removes local state during teardown.

## Verification

Local runs on 2026-12-09 used Windows x64, Node 26.7.0, npm 11.19.0, Wrangler 4.172.1, Miniflare 5.20261207.1, and workerd 1.20261207.1. The plan baseline was `48c0b79bc18d3166119aa590692bcb9bd855ddb3`. The pinned dependency tree was installed with `npm ci`.

The RSVP slice used `node --test tests/d1-atomicity.test.mjs` with seven scenarios. Price, payment, and totals used `node --test --test-name-pattern <criterion> tests/d1-atomicity.test.mjs` for their focused red and green runs.

| Trace | Focused red and green | Durable before and after |
| --- | --- | --- |
| AC-011 | Red returned 404 twice. Green returned 201 twice. | 3 seats taken and event revision 10 became 5 seats taken with two distinct new responders and revision 12. |
| AC-045 | Red returned 404 twice in each fixture. All five green races returned one 201 and one 409. | In each fresh fixture, 4 seats taken and revision 10 became 5 seats taken and revision 11. Only the winning responder had a new row. |
| Deadline equality | Red returned 404. Green rejected the write with 409 at the exact deadline. | The entire snapshot was identical. AC-011 also succeeded with the fixture clock one millisecond before its deadline. |
| AC-046 late CHECK failure and retry | Red returned 404. Green observed the injected CHECK failure and a 200 on explicit retry. | The error left price at 8050, event revision at 20, and all rows unchanged. The retry set price to 9000 and event revision to 21. The affected paid response reset while revisions advanced from 4 to 5 and 6 to 7 for the two affected responses. The unrelated response and all order rows stayed identical. |
| AC-046 false pre-write guard | Red returned 404. Green returned 409 for observed event revision 21 against stored revision 20. | The entire snapshot was identical. |
| AC-047 stale payment revision | Red committed the price change and reached a 404 for payment. Green rejected revision 4 with 409 and accepted revision 5. | The stale request preserved the unpaid flag, payment revision 5, event revision 21, and all other rows. The current revision committed paid status with payment revision 6 and event revision 22. |
| AC-050 exact satang | Red reached a 404 for totals after the persisted values matched. Green calculated the expected totals. | Stored prices were null, 0, and 8050. Three 8050-satang units plus the free line produced 24150 satang (241.50 baht), with two unknown-priced units tracked separately. The free-only order produced 0 satang and zero unknown units. |

The complete proof command passed 11 of 11 on two fresh databases, including ten final-seat races across the two runs. The existing `npm run test:d1` passed its migration and integrity scenario. `npm run build`, `npm run lint`, and `npm run typecheck` passed. The application build contains no proof routes or fault controls.

Every before and after snapshot showed zero guard rows. The local results support advancing the dependent mutation design. [D02 remote D1 verification](../tickets/d02-verify-real-line-and-remote-d1.md) remains pending.
## Review Triage Log

- The first rendezvous could release one requester a timer interval before the other. After review, AC-011 and all five AC-045 fixtures assert that both D1 batches were submitted before either settled.
- A03 CI showed that independent Worker timers could still release the writes in different turns. These fixtures now launch two independent D1 batches in one test Worker request and retain the submission and durable-state assertions. Staging request concurrency remains part of D02.
- The false pre-write guard originally compared only affected rows and global guards. Its final before and after check also compares every business table and the global guard rows and count.
