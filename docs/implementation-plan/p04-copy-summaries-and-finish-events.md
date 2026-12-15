---
title: 'P04 Copy current summaries and finish events with clear history'
type: feature
ticket: p04-copy-summaries-and-finish-events
created: '2026-12-15'
status: built
baseline_revision: d919ea9251e57d06bf9adfcb0d74778970b3d9ae
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/dashboard.html
  - design/page/organizer.html
  - design/page/home.html
  - customer-requirement/docs/API.md
---

**Ticket:** docs/tickets/p04-copy-summaries-and-finish-events.md

**Issue:** [#31](https://github.com/Capco-Thailand/LINE-appointment/issues/31)

<frozen-after-approval reason="Accepted product intent">

## Intent

**Traces:** AC-036, AC-037, AC-038.

**Problem:** Gathering has live dashboard totals and terminal event states, but viewers cannot copy a current privacy-filtered summary and organizers can complete a gathering without seeing outstanding payments.

**Approach:** Provide fresh Thai summaries for the clipboard, warn the organizer before completing with unpaid GOING accounts, and open terminal summaries from Past as read-only history.

## Boundaries & Constraints

**Always:** Apply existing event access to every copy and omit participant names, private notes, contact details, and identifiers from the text. Base copy on whole-event totals. Count unpaid GOING accounts when payment tracking is enabled. Recheck the count in the completion write so a new count requires review. Preserve independent duplication and existing invitation access.

**Never:** Send a LINE message, expose a participant roster in copied text, require every account to pay, or extend the available lifecycle transitions.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected behavior |
| --- | --- | --- |
| AC-036 | An authorized viewer clicks copy after dashboard data has changed | A fresh authorized read returns Thai event, participant, food, or payment text for the selected section. Participant and payment text contains aggregates only. Food keeps exact baht amounts and distinguishes unknown prices from free items. |
| Copy privacy | The viewer can see private notes on the dashboard, or uses copy after losing access | Copied text omits restricted notes and personal data for every role. Unauthenticated and unauthorized reads return the existing auth or generic not-found response. Unavailable sections produce no text. |
| Clipboard fallback | Clipboard access fails or the server read fails | A successful fresh read remains selectable for manual copy if clipboard access fails. A failed read clears any previous preview and never writes cached text. |
| Completion warning | Tracking is enabled and at least one GOING account is unpaid | The first attempt leaves the event closed and shows the unpaid account count. The organizer can back out or explicitly confirm. If the count changes to another positive value before the write, show the new count and require confirmation again. |
| Completion without warning | Tracking is disabled, no one is GOING, or every GOING account reports paid | The existing completion action succeeds without an unpaid warning, subject to existing lifecycle, session, and revision checks. |
| AC-037 / AC-038 | An authorized viewer opens a completed or cancelled event from Past | The dashboard opens with the matching Thai terminal status and a link back to Past. Details and saved personal responses remain readable. The event, RSVP, orders, and payment state cannot be edited. |

</frozen-after-approval>

## Code Map

- `src/server/events.ts` provides `canReadEvent`, API routing, and the guarded lifecycle update. `src/server/event-dashboard.ts` owns the authorized whole-event aggregates and exact food math. Reuse that read without querying participant profiles for export.
- `src/client/event-dashboard.tsx` places copy controls and inline feedback beside existing sections. Reuse the selectable fallback from `src/client/event-publication.tsx`. `src/client/event-management.tsx` owns organizer action feedback and existing focus behavior.
- `src/client/my-events.tsx` can link Past cards to the dashboard with the existing `homePath` state. The canonical view and direct management route already enforce terminal controls.

## Tasks & Acceptance

- [x] **AC-036 and copy privacy, authenticated API.** Add `P04 summary` to `tests/event-access.test.mjs`. Run `node --test --test-name-pattern='P04 summary' tests/event-access.test.mjs`. Expect Red because the summary route is absent. Add the four authorized reads, disabled section handling, and aggregate-only formatting. Verify fresh changes, privacy across roles, no-store, invalid sections, and exact and unknown amounts. Record Green with the same command.
- [x] **AC-037 and unpaid warning, real local D1 API.** Add `P04 completion` to `tests/event-access.test.mjs`. Run `node --test --test-name-pattern='P04 completion' tests/event-access.test.mjs`. Expect Red because O05 currently completes on the first request. Add a `409 COMPLETION_CONFIRMATION_REQUIRED` response and a `confirmUnpaid` count bound to the write. Verify owner access, unpaid account versus guest counts, enabled and disabled tracking, zero unpaid, payment races, and immutable terminal records. Keep O05 passing. Record Green with the same command.
- [x] **AC-036, clipboard fallback, disabled payment, AC-037 and AC-038, Chromium against the Worker.** Add focused `P04` scenarios in `tests/browser/event-dashboard.spec.ts` and `tests/browser/event-lifecycle.spec.ts`. Run `npm run test:routing -- --grep P04` per scenario. Expect Red on the absent copy controls, missing confirmation step, and Past links that open the canonical view instead of the dashboard. Implement the corresponding UI in each slice. Cover fresh copy, failed read, manual selection, warning cancel and confirm, both Past states, navigation back, and absence of edit controls. Update the A04 Past navigation assertion in `tests/browser/my-events.spec.ts`. Record Green and attach 320 px and 1280 px application and approved reference captures.
- [x] Update `customer-requirement/docs/API.md`, `customer-requirement/TASKS.md`, and `customer-requirement/PROGRESS.md` with the contract and verification. Run `npm run check` and `npm run test:routing`.
- [ ] Link issue #31 and the verification in the implementation PR and merge under the repository policy.

## Implementation Notes

- The summary endpoint reuses the dashboard's authorized aggregate snapshot and skips the participant-page query. Disabled sections return a null text value.
- Completion evaluates the unpaid count in the same D1 transaction as the lifecycle update. When the guard prevents the update, the review count comes from that transaction.
- Past cards open the dashboard. The dashboard links back to Past and keeps the saved personal response available through the event page.

## Plan Change Log

## Review Triage Log

| Finding | Verdict | Evidence and action |
| --- | --- | --- |
| Participant and payment copy include the event title | Medium, patch | The formatter adds a free-text title to both sections. Keep the fixed section labels and aggregate counts only. |
| A disabled section stays visible after a fresh copy returns null | Medium, patch | The stale dashboard continues to render the copy action. Remove the newly unavailable section from the displayed snapshot and retain the feedback. |
| A terminal dashboard opened without router state links to the default Home view | Low, patch | A new tab from Past receives only the dashboard path. Fall back to Past for terminal dashboards and preserve any explicit origin. |
| Terminal history test covers only a participant | Low, patch | The current assertion cannot distinguish terminal owner behavior from participant behavior. Exercise a terminal owner and check that independent duplication remains available. |
| Manual summary time reduction lacks measurement | Low, defer to release verification | PRD §19 requires a real-user timing comparison. Record it as pending in the evidence, separate from the functional P04 acceptance results. |
| Browser evidence links require the worktree | Low, patch documentation | The reports are local artifacts. Label them accordingly and identify the Quality workflow artifact for shared evidence once the PR runs. |

## Design Notes

Keep P03’s participant page separate from the data copied by the user. A fresh request supplies copy text; a labeled read-only field keeps it available if the browser rejects clipboard access. Use the O05 completion route for both attempts so the warning and mutation share one authorization boundary. P05 owns broader accessibility and analytics work.

## Verification

**Commands:**

- `node --test --test-name-pattern='P04' tests/event-access.test.mjs`
- `npm run check`
- `npm run test:routing`

The HTTP checks establish authorization, exact output and database state. Chromium establishes copy interaction, feedback, navigation and visible controls. Real LINE devices remain in D02. Use synthetic data for all local evidence. Record observed Red and Green results and the Playwright report here.

| Coverage | Test-first result | Latest focused result |
| --- | --- | --- |
| AC-036 summary and copy privacy | `node --test --test-name-pattern='P04 summary' tests/event-access.test.mjs` returned 404 on the authorized read because the route was absent. | Passed. The four sections use fresh data for the same event across roles. Access loss, invalid sections, private no-store, aggregate-only text, disabled sections, and exact, free, or unknown food prices are covered. |
| AC-037 completion and terminal writes | `node --test --test-name-pattern='P04 completion' tests/event-access.test.mjs` completed on the first unpaid attempt. | Both P04 scenarios passed. The API covers the owner-only warning, guest count versus account count, reconfirmation after a real payment changes the count, terminal immutability, and direct completion with disabled tracking or zero unpaid accounts. |
| AC-036, AC-037 and AC-038 UI | `npm run test:routing -- --grep P04` failed at the missing copy action, missing confirmation, and canonical Past link. | All three scenarios passed in Chromium 159.0.8154.6 on Dec 15, 2026. They cover fresh copy and privacy, a selectable fallback, failed and disabled sections, warning dismissal and reconfirmation, and the completed and cancelled Past dashboards and saved responses. |

Local D1 and Chromium checks used synthetic accounts and events on baseline `d919ea9251e57d06bf9adfcb0d74778970b3d9ae` with the P04 changes. The focused HTML report includes 320 px and 1280 px application and approved-reference captures. Visual review checked wrapped Thai text, visible focus and selection, and the placement of the warning and terminal status. Real LINE device verification remains in D02. [Local focused Chromium report](../../.wrangler/p04-verification/focused-browser-report/index.html)

After review fixes, the full quality gate passed lint, strict typecheck, 93 Node tests and the production build. Vite reported a 501.32 kB minified client chunk. All 67 Chromium scenarios passed, including A04 Past navigation and O05 transitions. The local archive requires this worktree. The pull request’s Gathering quality workflow publishes the shared `playwright-report` artifact when available. [Local final browser report archive](../../.wrangler/p04-verification/playwright-report-final.zip)

The review follow-up passed the focused D1 summary test and two focused Chromium scenarios. They cover title omission from aggregate copies, immediate removal of disabled sections, and owner history opened directly with independent duplication from the saved event. [Local review Chromium report](../../.wrangler/p04-verification/review-browser-report/index.html)

Release verification still needs real-user timing for the proposed 80% reduction in manual summary time from PRD §19. Compare the time organizers spend preparing equivalent summaries manually and with Gathering. [PRD §19 Success Metrics](../../customer-requirement/PRD.md#19-success-metrics)

GitHub reported no ruleset for `main`, and the branch protection API returned `Branch not protected`. The required POD 4 policy status is unconfigured. [Foundation GitHub setup](../../foundation/docs/TICKETING.md#github-setup)
