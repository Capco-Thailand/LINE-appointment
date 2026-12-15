---
title: 'D02 Verify real LINE and remote D1 behavior on staging'
type: feature
ticket: d02-verify-real-line-and-remote-d1
created: '2026-12-15'
status: draft
baseline_revision: cebc37f4b2ada7d97ca99d17e45e4db8f56ab53e
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/DEPLOYMENT.md
  - customer-requirement/docs/DECISIONS.md
  - customer-requirement/docs/DATABASE.md
  - customer-requirement/docs/TEST_PLAN.md
  - customer-requirement/docs/API.md
  - customer-requirement/docs/MVP_COVERAGE.md
---

**Ticket:** docs/tickets/d02-verify-real-line-and-remote-d1.md

**Issue:** [#11](https://github.com/Capco-Thailand/LINE-appointment/issues/11)

<frozen-after-approval reason="Accepted product intent">

## Intent

**Traces:** AC-001, AC-006, AC-011, AC-041, AC-044–AC-047, AC-050, Q-06.

**Problem:** Local D1 and synthetic LINE tests cannot establish correctness on the deployed Worker or compatibility on real LINE devices.

**Approach:** Verify the approved staging deployment through its existing application routes with synthetic records. Record device, race, rollback, exact-money and workload evidence separately.

## Boundaries & Constraints

**Always:** Verify the deployed revision, exact staging origin and D1 binding before writes. Use normal LINE sign-in with approved test accounts, staging-scoped access, and run-specific fixture IDs. Require owner authorization for remote data mutations and explicit approval of the rollback fault and cleanup. Use an exclusive test window and a fault scoped to a single disposable event and response. Remove it even if a check fails, verify removal, and account for every written fixture. Stop on target mismatch, an invariant failure or an exceeded budget.

**Never:** Test production, mint sessions, add a deployed test hook, log credentials or invitation links, alter unrelated rows, or split an atomic batch to pass a load test. D03 owns privacy and operating approval, D04 owns recovery rehearsal, and D05 owns release sign-off.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-001 / 006 / 044 | An approved tester opens a staged invitation on iOS LINE, Android LINE or an external browser | Normal sign-in resumes the event. Share and open the invitation with a test recipient, submit RSVP, hard refresh and verify saved state. Record actual share picker or fallback behavior, recovery, and accessible controls on each applicable device. |
| AC-011 / 045 | Two distinct authorized guests submit at the same time, with space for both or only one remaining slot | Both persist when they fit. Exactly one wins the last slot, the loser receives the documented conflict or capacity response, and persisted headcount, response and food rows have no partial or duplicate writes. |
| AC-041 / 047 | Price commit precedes a payment report with the old revision, or a paid write precedes a previously reviewed price change | The former rejects stale payment. The latter rejects the stale price confirmation, then a fresh preview and apply reset payment atomically. Neither order leaves a paid flag against the old obligation. |
| AC-046 | An authorized, run-scoped fault aborts payment reset after the batch attempts price and event changes | Compare before and after price, revisions, payment, orders and guard state. All remain identical. Remove the fault and confirm the same review can apply successfully. |
| AC-050 | Current menu and order data includes 0.01, 0.02, zero and unknown prices | Remote D1 keeps cents as integer satang and unknown as NULL. An order with the first two items totals 0.03 baht, and zero and unknown stay distinct in the response and dashboard. |
| Q-06 | The affected-account and concurrent traffic profile has written approval | Measure the deployed Worker’s price preview and apply at that shape. Verify exact affected and unaffected states, aggregate latency, Worker/D1 errors and available CPU and row metrics. An unapproved workload or missing material measurements cannot pass this criterion. |

</frozen-after-approval>

## Code Map

- `scripts/staging.mjs` and `tests/staging-target.test.mjs` define the staging target guard. Reuse this validation in `scripts/d02-staging-verification.mjs`. Use `docs/implementation-plan/d01-deploy-isolated-staging.md` for the approved resource record.
- `tests/event-access.test.mjs` covers R01/P01/P02 capacity, payment and fault scenarios on disposable D1. `src/server/events.ts` serves these behaviors through the authorized response, payment, menu preview and menu update routes. Use those deployed handlers for staging mutations.
- Keep run logs and device reports in `.wrangler/d02-verification/`. Write sanitized results to this plan and `customer-requirement/PROGRESS.md`.

## Tasks & Acceptance

- [ ] **Target guard.** Add `D02 staging target and cleanup manifest` in `tests/d02-staging-target.test.mjs`. Run `node --test tests/d02-staging-target.test.mjs`. Expect Red for a missing guard or accepted mismatched target. Verify wrong or missing origin, Worker, account and database, overrides, and unregistered fixture IDs make zero remote writes. Verify preflight excludes mutations. Record Green before a real write.
- [ ] **Real LINE.** On three approved client types, follow the device outcomes above. Verify LIFF endpoint and `openid` and `profile` scopes first. Record tester role labels, device and app versions, timestamps, Worker version, steps and observed outcomes using redacted screenshots or log entries. Keep anonymous smoke separate from device sign-off.
- [ ] **Remote D1 correctness.** Repeat each capacity and price/payment order at least ten times with fresh fixtures. Use synchronized guest requests for capacity and a verified commit barrier for each paid/price order. Compare normalized persisted snapshots with expected values between attempts. Then run the approved fault-and-retry case and money matrix. Never infer server commit order from response arrival time alone.
- [ ] **Workload.** Run only the separately approved Q-06 profile. Record sample counts, timings, failures, quota and invariant checks. Distinguish network-inclusive request timing from measured Worker/backend timing. Record limits that could not be measured and verify fixture cleanup.
- [ ] **Handover.** Run the configured local quality gate, link results per AC and issue #11, and keep all blocked criteria open. Publish the verification PR only with the required approval and evidence.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Use one organizer and two participant test identities in separate sessions. Fixture preload for fan-out requires separately authorized scoped staging access and can create inert synthetic rows without supplying app sessions. Share and clipboard screenshots must show no token. Compare the agreed workload with the current [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and record the actual account plan before measuring.

## Readiness and approvals

- **High risk plan review.** A different write-authorized maintainer must approve the exact plan commit on issue #11 under Foundation's ticket workflow. Record the comment link before writing the harness or tests.
- **Device and write approval.** Confirm access to an approved iOS LINE device, Android LINE device and external browser, plus the test roles and the authorized staging fixture, fault and cleanup window. Supply access through the existing approved channel.
- **Proposed Q-06 profile for owner confirmation.** Measure price reset at 10, 50 and 100 affected paid GOING accounts, with two synthetic order lines per account and one shared affected item. Run three trials per tier and one update at a time. Run a separate overlap trial with up to five concurrent dashboard reads only if approved. Record individual timings and max per tier. This is a staging test envelope, not an event-size limit. Confirm any latency acceptance thresholds separately. PRD §16.1 proposes event page readiness within 3 seconds on a normal network and response save within 2 seconds at the backend under agreed load.

## Verification

- 2026-12-15 ICT, read-only preflight. The [P05 staging deployment](https://github.com/Capco-Thailand/LINE-appointment/actions/runs/49459595733) succeeded for `cebc37f4b2ada7d97ca99d17e45e4db8f56ab53e`, Worker version `cd5044a1-48b1-4ae3-bb48-ec5dbc473e7b`. CI reported no pending migrations. The staging origin served HTML 200 for `/` and a synthetic event path. `/api/health` returned JSON 200. An unknown API path returned JSON 404 with `Cache-Control: private, no-store`.
- Real-device, authorized remote D1, fault and workload results are pending. The preflight did not access test accounts or write staging data.
