---
title: Prove D1 atomicity and concurrency locally
type: feature
ticket: f04-prove-local-d1-atomic-writes
created: '2026-12-09'
status: draft
baseline_revision: 48c0b79bc18d3166119aa590692bcb9bd855ddb3
route: full
route_source: auto
risk: high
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

## Verification

Run `node --test tests/d1-atomicity.test.mjs`, `npm run test:d1`, `npm run build`, `npm run lint`, and `npm run typecheck`. Document each focused red and green run and the local runtime used. The high-risk plan approval is required before adding the tests or implementation.
