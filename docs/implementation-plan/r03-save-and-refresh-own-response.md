---
title: 'R03 — Edit and save the current user’s response atomically'
type: feature
ticket: 'r03-save-and-refresh-own-response'
created: '2026-12-14'
status: draft
baseline_revision: '7fa6f9328c17eb35e2cf8c766eb9dd82c4c4a4b8'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, customer-requirement/docs/API.md]
---

**Ticket:** docs/tickets/r03-save-and-refresh-own-response.md

**Issue:** [#33](https://github.com/Capco-Thailand/LINE-appointment/issues/33)

<frozen-after-approval reason="Approved product intent">

## Intent

**Traces:** AC-012, AC-013.

**Problem:** R01 and R02 already save the response and orders in one guarded transaction. An identical retry with the original event revision can still report a conflict after the first request committed. A successful write can also leave an older response visible if the canonical event advances before the UI reconciles the two results.

**Approach:** Make equivalent retries safe and show persisted response and event data after a successful save. Keep pending field edits available when a real conflict requires a refresh.

## Boundaries & Constraints

**Always:** Use session identity and event access at the API boundary. Keep RSVP, order and revision changes atomic. Keep the original submission timestamp and advance the saved response version on a substantive edit. A stale request may return the current persisted state only when its requested fields and full food selection, when supplied, already match. This path performs no write. A request that changes state still checks own and event revisions and current eligibility. Refresh available aggregate data, including the current RSVP counts, without replacing a newer snapshot with an older one.

**Never:** Widen access to other responses, loosen payment guards, or implement the P01 payment reset or P03 shared dashboard.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-012 | Two identical own-response PUTs arrive while one combined RSVP and food edit is in flight | Both can return the same persisted result. The database contains one response and its matching order set. The first submission timestamp is preserved. The substantive edit advances the response and event revisions once. |
| AC-012 | Two different stale edits race for the same response | At most one commits. The loser returns a conflict and leaves the winner’s response and order set intact. |
| AC-013 | A caller supplies another response identity or tries to write without event access | Reject the attempt. Keep the other person's response and orders unchanged. |
| R03 | A step in the combined write fails | Roll back the response, orders and event revision. Preserve the draft in the app for retry. |
| R03 | The client saves from a stale snapshot | Show a refresh action. After refresh show the latest saved state and keep pending edits available for review, rebasing untouched fields on the latest values. |
| R03 | A save succeeds while a newer canonical event snapshot becomes visible | Use the persisted response for feedback. Reconcile the latest authorized response and available counts without requiring a reload or repeating the PUT. Preserve existing unavailable and session handling. |

</frozen-after-approval>

## Code Map

- `src/server/events.ts` parses the PUT and explains no-op, stale revision and D1 guard outcomes. Reuse the same decision rules before a write and after a guard failure.
- `src/server/event-response.ts` owns the access-scoped snapshot, payment assessment and guarded D1 batch. Reuse the transaction and its existing constraints.
- `src/client/event-rsvp.tsx` owns save feedback, the private snapshot and pending edits. `src/client/event-rsvp-food.tsx` rebases individual food fields.
- `src/client/event-access.tsx` reconciles canonical event and private response revisions. Keep its protection against stale event or lifecycle data.
- `tests/event-access.test.mjs` has the RSVP fixture and D1 batch contention utilities. `tests/browser/event-response.spec.ts` has independent events and response screenshots.

## Tasks & Acceptance

**Execution:**

- [ ] Add **R03 concurrent duplicate and conflicting own edits** in `tests/event-access.test.mjs`. Run `node --test --test-name-pattern="R03 concurrent" tests/event-access.test.mjs`. Expect Red because the duplicate carrying the original event revision returns 409 after the winning write. Assert one response and order set, original timestamp, one version advance and persisted result equality. Also prove that different stale edits cannot write. Make the matching retry return the persisted snapshot without bypassing mutation guards, then record Green.
- [ ] Run focused authorization and rollback evidence in `tests/event-access.test.mjs` with `node --test --test-name-pattern="R03|R01 access|R02 guards unavailable" tests/event-access.test.mjs`. Use the existing scenarios where they prove the combined response and order boundary. Add a focused case only for a remaining acceptance gap. Record baseline results and any expected behavioral Red before changing code.
- [ ] Add **R03 reconciles saved response after a newer event snapshot** in `tests/browser/event-response.spec.ts`. Run `npm run test:routing -- tests/browser/event-response.spec.ts -g "R03"`. Expect Red because the older successful PUT snapshot is rejected and the app leaves the previous saved response visible until manual refresh. Assert a reconciliation GET, refreshed own response and counts, and no extra PUT. Also verify recoverable conflict keeps changes available for review. Confirm access and lifecycle behavior and capture desktop and 320 px evidence before recording Green.
- [ ] Update `customer-requirement/docs/API.md` and the progress log with the retry contract and acceptance evidence. Link Issue #33 in the implementation PR.

**Acceptance:** Every matrix row has passing public API or browser evidence. Distinguish a safe retry, a genuine conflict and a failed reconciliation after a confirmed write.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Verification

- `npm run check` passes lint, strict typecheck, Node tests and the build.
- `npm run test:routing` passes browser regressions. Archive the full report and screenshots. Use an isolated synthetic preview when local development variables override the intended test origin.
