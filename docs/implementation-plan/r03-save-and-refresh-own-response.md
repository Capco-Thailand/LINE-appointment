---
title: 'R03 — Edit and save the current user’s response atomically'
type: feature
ticket: 'r03-save-and-refresh-own-response'
created: '2026-12-14'
status: built
baseline_revision: '7fa6f9328c17eb35e2cf8c766eb9dd82c4c4a4b8'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/response.html, customer-requirement/docs/API.md]
---

**Ticket:** docs/tickets/r03-save-and-refresh-own-response.md

**Issue:** [#33](https://github.com/Capco-Thailand/LINE-appointment/issues/33)

**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/33#issuecomment-7689984071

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

- [x] Add **R03 concurrent duplicate and conflicting own edits** in `tests/event-access.test.mjs`. Run `node --test --test-name-pattern="R03 concurrent" tests/event-access.test.mjs`. Expect Red because the duplicate carrying the original event revision returns 409 after the winning write. Assert one response and order set, original timestamp, one version advance and persisted result equality. Also prove that different stale edits cannot write. Make the matching retry return the persisted snapshot without bypassing mutation guards, then record Green.
- [x] Run focused authorization and rollback evidence in `tests/event-access.test.mjs` with `node --test --test-name-pattern="R03|R01 access|R02 guards unavailable" tests/event-access.test.mjs`. Use the existing scenarios where they prove the combined response and order boundary. Add a focused case only for a remaining acceptance gap. Record baseline results and any expected behavioral Red before changing code.
- [x] Add **R03 reconciles saved response after a newer event snapshot** in `tests/browser/event-response.spec.ts`. Run `npm run test:routing -- tests/browser/event-response.spec.ts -g "R03"`. Expect Red because the older successful PUT snapshot is rejected and the app leaves the previous saved response visible until manual refresh. Assert a reconciliation GET, refreshed own response and counts, and no extra PUT. Also verify recoverable conflict keeps changes available for review. Confirm access and lifecycle behavior and capture desktop and 320 px evidence before recording Green.
- [x] Update `customer-requirement/docs/API.md` and the progress log with the retry contract and acceptance evidence.
- [x] Prepare the implementation PR with its link to Issue #33.

**Acceptance:** Every matrix row has passing public API or browser evidence. Distinguish a safe retry, a genuine conflict and a failed reconciliation after a confirmed write.

## Implementation Notes

- The PUT uses the same decision before starting the guarded batch and after a guard rejection. An equivalent request may reuse the persisted result with an older event revision. The guarded transaction still owns every substantive edit.
- A confirmed PUT reconciles through an own-response GET when the canonical event has advanced. If the first GET also falls behind a newer canonical snapshot, the form tries once more. After a failed read or continued mismatch, it keeps the confirmed save visible and offers a refresh. A recovery read retains the confirmation, including in read-only history.
- Unsubmitted conflict edits are retained field by field as untouched values follow the refreshed response. A headcount edit retains GOING because that count is part of an attendance response. If a pending food note loses its order, the note stays visible for the participant to clear or reselect the item where available.

## Plan Change Log

## Review Triage Log

| Finding | Verdict and action |
| --- | --- |
| A failed manual refresh could replace a confirmed save message with a generic error. | Medium, patched. Manual refresh keeps confirmed-save feedback through repeated failures and recovery. |
| Canonical state could advance again during reconciliation and leave pre-save data visible. | Medium, patched. The form makes one additional bounded read for a continuing revision mismatch. Blocked or failed reads leave a manual refresh action. |
| A pending note could disappear when refresh reintroduced an order quantity of zero. | Medium, patched. The form shows the pending note and asks the viewer to select the item again or clear the note. Explicit quantity-zero removals remain valid. |
| Existing AC-013 evidence did not target a different participant's persisted response and order. | Medium, patched. The API scenario now targets a separate authorized participant's saved identity and verifies no persisted change. |
| The backlog lacked R03 verification traceability. | Low, patched. The R03 entry links to verification alongside the existing progress entry. |

## Verification

- `npm run check` passes lint, strict typecheck, Node tests and the build.
- `npm run test:routing` passes browser regressions. Archive the full report and screenshots. Use an isolated synthetic preview when local development variables override the intended test origin.

### Red-to-green evidence

- API baseline: `node --test --test-name-pattern="R03|R01 access|R02 guards unavailable|R01 payment" tests/event-access.test.mjs` reproduced the expected `409 STALE_REVISION` on the identical replay after the winning batch. The three existing access, order rollback, and payment scenarios passed. The same command passed all four scenarios after the fix.
- Browser baseline: the isolated Chromium preview returned 200 for the PUT, and the saved card remained at one person after the newer canonical state showed three. The R03 scenario passed after adding the reconciliation GET. The final suite also covers field rebasing, rollback and a second save into cancelled read-only history.

| Plan scenario | Verification layer and scenario | Observable result |
| --- | --- | --- |
| AC-012, identical edits | Local D1 API, `R03 concurrent duplicate and conflicting own edits` | Both PUTs return the same view. A later retry and GET agree. One response and order survive with the first submission time and one increment to each revision. |
| AC-012, different stale edits | Local D1 API, same scenario | The delayed edit with a different order note gets 409. The winning response and order remain intact. |
| AC-013, access and response identity | Local D1 API, same scenario and `R01 access` | A guest's attempt to target the organizer's actual saved response ID is rejected. An outsider gets the generic 404 even with equivalent input. Both accounts' persisted responses and orders stay intact. |
| Combined rollback | Local D1 API, `R02 guards unavailable` and `R01 payment`. Chromium, `R03 reconciles saved response after a newer event snapshot`. | Order and revision failures leave the transaction unchanged. The browser retains the draft after a failed order write so the participant can retry. |
| Recoverable conflict | Chromium, same R03 scenario and `R01 AC-012 AC-014 AC-015` | Refresh shows the latest saved status, count and order. Edited fields remain available, and untouched count and quantity take the latest values. A pending headcount edit retains GOING even when the saved status changes to MAYBE. |
| Confirmed write with newer canonical state | Chromium, same R03 scenario | One additional GET catches up when the first reconciliation is overtaken. Failed automatic and manual reads retain the save confirmation. Recovery updates the saved response and counts without another PUT, including in cancelled history. |

### Final local run

- On 2026-12-14, the R03 working tree based on `e666057f9c8b215f8ffbb8849c4bc02674dd6aad` passed lint, strict typecheck, all 76 Node tests and the production build with Node 26.7.0 and npm 11.19.0. The run was sequential with Chromium after the overlapping run hit Wrangler migration startup timeouts. [Quality log](../../.wrangler/r03-verification/quality-final.log)
- `npm run test:routing -- --config .wrangler/r03-verification/playwright.config.ts` passed all 60 scenarios in Playwright 1.65.2 with Chromium 159.0.8154.6. The generated preview used synthetic local variables and preserved the workspace's development settings. The A03 browser scenario waits for the restored canonical page before asserting against the reload response. [Routing log](../../.wrangler/r03-verification/routing-final.log)
- The complete HTML archive includes the R03 app and Response prototype attachments at 320 and 1280 px, plus captures for conflict, rollback, failed reconciliation and cancelled history. The archive passed its ZIP integrity check after the review fixes. SHA-256 `fc20e8a05e29cf5c7b3c5d0268bc9639fa1be4bf2d3c936180ce2ea4edf3a565`. [Archived report](../../.wrangler/r03-verification/playwright-report-reviewed.zip)
