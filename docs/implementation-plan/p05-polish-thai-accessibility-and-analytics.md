---
title: 'P05 Verify Thai accessibility and minimize product analytics'
type: feature
ticket: p05-polish-thai-accessibility-and-analytics
created: '2026-12-15'
status: built
baseline_revision: 7826370f8287749ba7433be36de3c31f0b9940d8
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
  - docs/UX_THEME_FOUNDATION.md
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/index.html
  - customer-requirement/docs/UX_UI.md
  - customer-requirement/docs/SECURITY.md
  - customer-requirement/docs/TEST_PLAN.md
  - customer-requirement/PRD.md
---

**Ticket:** docs/tickets/p05-polish-thai-accessibility-and-analytics.md

**Issue:** [#32](https://github.com/Capco-Thailand/LINE-appointment/issues/32)

<frozen-after-approval reason="Accepted product intent">

## Intent

**Traces:** P05 acceptance criteria, PRD §§16.5–16.6 and 19–20, FR-001–FR-030.

**Problem:** Several core screens have gaps in Thai recovery and keyboard behavior. Gathering also lacks a verified minimal analytics contract and a single map from MVP requirements to evidence.

**Approach:** Fix observed gaps in the approved flows, capture the approved event names in controlled tests, and audit each MVP Must requirement.

## Boundaries & Constraints

**Always:** Preserve the approved Thai design, access levels, and saved states. Record one event for each qualifying action per event name. Send the capture sink only an allowlisted name. Default to no capture in normal builds. D03 owns approval of deployed collection and its privacy and retention decisions.

**Never:** Include identifiers, URLs, timestamps, free text, order or payment details, credentials, or request context in analytics. Add provider calls, telemetry endpoints, storage, or deployment settings. Treat proposed KPI targets as measured or include post-MVP FR-031–033 in the audit.

## I/O & Edge-Case Matrix

| Criterion | Scenario | Expected behavior |
| --- | --- | --- |
| Thai states | Core sign-in, Home, organizer, RSVP, dashboard and history load, return empty, or fail recoverably | Thai feedback explains the active state. Empty Home views fit their contents. Transient event and terminal response reads can be retried in place and failed retries remain actionable. |
| Mobile and keyboard | Core controls at 320 px, with enlarged text, or after a focused control disappears | No horizontal overflow. Actions remain legible, labeled, reachable and at least 44 px where applicable. Errors and recoveries announce state and return focus to an active control or heading. |
| Analytics capture | Authorized actions commit or visible reads, LINE share and clipboard writes succeed | Only the 16 names in PRD §20 are eligible. First and updated RSVPs are distinguished. Record food changes and paid-to-unpaid resets once per committed operation. Count each view on first visible load and share or copy on confirmed success. |
| Analytics privacy | A request is rejected, rolled back, previewed, replayed, or leaves data unchanged, or an optional sink fails | No mutation events for those requests. Provider cancellations and copy fallback selection report no success. A capture failure never changes an application result. No outbound collection in normal builds. |
| MVP audit | A reviewer follows FR-001 through FR-030 | Every row links to an owning ticket and observed evidence or a named blocker. Distinguish local tests, remote verification and proposed KPIs. |

</frozen-after-approval>

## Code Map

- `src/client/main.tsx`, `event-access.tsx`, `event-rsvp.tsx`, `my-events.tsx`, `event-dashboard.tsx`, and `styles.css` own route fallback, retry, empty state, and focus behavior. Reuse existing panels, labels, and Thai design patterns.
- `src/server/worker.ts`, `auth/line-login.ts`, `event-drafts.ts`, and `events.ts` expose confirmed writes. Add a names-only recorder using `src/shared/product-analytics.ts`, with optional Worker injection through `createApp` and client observation through the test build. UI outcomes come from canonical event and dashboard loads, `event-publication.tsx`, and dashboard copy.
- `tests/support/browser-auth.ts`, `tests/support/vite.config.ts`, and the existing LINE, Home, RSVP and dashboard specs provide disposable D1 and controllable responses. `docs/implementation-plan/` and `customer-requirement/docs/TEST_PLAN.md` supply audit references.

## Tasks & Acceptance

- [x] **Thai recovery.** Add `P05 Thai recovery` to `tests/browser/p05-accessibility.spec.ts`; run `npm run test:routing -- --grep 'P05 Thai recovery'`. Expect Red on the missing terminal retry or full document reload on event retry. Add in-place recovery, Thai alert and loading announcements, useful focus, a Thai unknown-route fallback, and view-specific Home empty copy. Verify unauthenticated and unavailable routes retain their existing privacy boundary.
- [x] **Mobile and focus.** Add `P05 mobile and focus` in the same spec; run `npm run test:routing -- --grep 'P05 mobile and focus'`. Expect Red when disabled summary copy removes keyboard focus. Fix the demonstrated gap and any observed overflow or target failures. Verify representative core routes at 320 and 1280 px, enlarged Thai text, accessible names, and focus and status feedback. Compare against the approved mockups and attach both captures.
- [x] **Analytics.** Add `P05 analytics` public API tests in `tests/product-analytics.test.mjs` and browser tests in `tests/browser/p05-analytics.spec.ts`. Run `node --test tests/product-analytics.test.mjs` and `npm run test:routing -- --grep 'P05 analytics'` in slices. Expect Red on missing committed or visible success events. Instrument existing success branches and use a test-only sink to verify all 16 names, exact `{ name }` payloads, absence on failed, duplicate and no-op paths, and sink failure isolation. Never infer a confirmed send from an unknown picker result or copy from selected fallback text.
- [x] **Coverage audit.** Add `customer-requirement/docs/MVP_COVERAGE.md` and link it from `TEST_PLAN.md`. Check every Must row against the PRD, owning ticket and actual evidence. Record D02–D05 verification gaps and unmeasured KPI targets. Update `TASKS.md` and `PROGRESS.md`.
- [ ] Link issue #32 and verification in the implementation PR and merge under the repository policy.

## Implementation Notes

Event and saved-response reads keep their retry action available during transient failures. A successful retry returns focus to a heading when the retry control goes away. Dashboard section changes move focus to the available participant tab when the selected feature disappears. Home explains its three empty views in Thai. Signed-in requests for unknown app pages show a Thai fallback, and invalid invitations retain their generic access message.

The Worker records confirmed mutations after writes commit. View events wait for a rendered route and a visible document and count once per route visit. A confirmed LINE picker result counts as an invitation share. A successful clipboard write counts only for summary copy. Capture has no default sink and the browser observer is compiled into the test build only. [MVP coverage audit](../../customer-requirement/docs/MVP_COVERAGE.md)

## Plan Change Log

## Review Triage Log

| Finding | Verdict and action |
| --- | --- |
| A concurrent manual payment or price reset can be attributed to a same-obligation RSVP | Medium, patch. The batch guard leaves payment untouched on these writes. Emit reset only when the committing RSVP changes the obligation and resets a paid response. |
| Background session renewal can recount the current dashboard visit | Low, patch. Revalidating a session unmounts the route without creating a browser navigation. Keep the first-load count stable across this recovery. |
| A failed LINE sign-in leaves focus on the page body | Medium, patch. The focused trigger is removed during loading. Restore the retry control after an interactive failure. |
| Repeated preview or share load failures lose the retry control’s focus | Medium, patch. Keep the retry control mounted during the request and announce loading without replacing its action. |
| Mobile proof jumps to the target and lacks a recorded visual comparison | Low, patch. Use actual Tab navigation for the keyboard assertions and record the observed application and mockup comparison. |
| FR-004 gives no blocker for general edits while PUBLISHED | Medium, patch the audit. The owner’s general edit route accepts DRAFT and effectively CLOSED events. Record the difference from the PRD matrix for D05. |
| Linux CI measured 338 px at a 320 px viewport on signed-in Home with 200% text | Medium, patch. The authenticated toolbar forced the brand and logout onto one row. Let the toolbar wrap and check the logout control’s size and bounds under wider text spacing. |

## Design Notes

Keep feedback near the action and reuse established focus styles. Count a payment reset once when an operation moves one or more paid accounts to unpaid. Synthetic capture proves the contract and completion boundaries. User timing, aggregate conversion, retention, and real assistive technology behavior need later release evidence.

## Verification

| Criterion | Baseline | Result |
| --- | --- | --- |
| Thai recovery | Chromium reproduced a full document navigation and lost focus on event retry. | Chromium verified two failures followed by recovery in place for event and terminal response reads, Thai status and alert feedback, Home empty states, signed-in unknown routes, and private access boundaries. |
| Mobile and focus | Chromium reproduced focus loss when an unavailable payment summary removed the copy control. | Chromium verified focus recovery, accessible names and 44 px targets at 320 and 1280 px across six core screens. Text enlarged to 200% at 320 px remained within the viewport. The HTML report includes matched-width application and approved mockup captures for each screen. |
| Analytics | The API completed organizer operations with an empty capture. Chromium rendered an event with no capture after its retry. | Three public API scenarios and one Chromium scenario verified all 16 exact names-only payloads, confirmed LINE and clipboard outcomes, no capture for a hidden yet unshown route, rejection and rollback, preview/replay/no-op, first-load deduplication, and failing sink isolation. |
| MVP audit | Documentation check. | Verified all 30 sequential FR IDs and each evidence path and heading. D05 owns clarification of general edits while PUBLISHED, the PRD restaurant details field, and participant display of payment instructions. |

- On 2026-12-15, the reviewed P05 working tree based on `7826370f8287749ba7433be36de3c31f0b9940d8` passed `npm run check` with Node 26.7.0 and npm 11.19.0. Lint, strict typecheck, all 96 Node tests and the production build passed. The production client has no test capture destination. Vite reported a 504.37 kB minified client chunk. [Local quality log](../../.wrangler/p05-verification/quality-final.log)
- `npm run test:routing` passed all 73 scenarios with Playwright 1.65.2 and Chromium 159.0.8154.6. The complete report includes all attachments and passed its ZIP integrity check. SHA-256 `c783dbfb20bd64372a9d9da095849841a16fc5f7905a1074553143565e4370a2`. The linked files are local to this worktree. The PR’s Gathering quality workflow publishes the shared `playwright-report` artifact. [Local browser log](../../.wrangler/p05-verification/routing-final.log) · [Local browser report archive](../../.wrangler/p05-verification/playwright-report-final.zip)
### Focused review verification

- The [first GitHub quality run](https://github.com/Capco-Thailand/LINE-appointment/actions/runs/49458191738) exposed the signed-in toolbar overflow on Linux Chromium. Local Chromium reproduced the same nonwrapping behavior with wider toolbar text spacing and measured 355 px before the fix and 320 px after it. The unchanged 200% text check and added logout bounds assertions passed. [Local Red report](../../.wrangler/p05-linux-layout/red/index.html) · [Local Green report](../../.wrangler/p05-linux-layout/green/index.html)

- The public D1 regression test toggled payment manually to unpaid immediately before a headcount-only RSVP batch. The first run recorded a false reset. After the fix, all three analytics API scenarios passed and that interleaving recorded only the manual payment update and the RSVP edit. [Targeted API log](../../.wrangler/p05-review/analytics.log)
- Six focused Chromium scenarios passed. A dashboard refresh after HTTP 401 and an authorized session refresh retained one view event at the same URL. Keyboard sign-in and consecutive preview and share read failures preserved a reachable retry. The layout scenario uses Tab and asserts which control received focus at both widths. [Targeted Chromium report](../../.wrangler/p05-review/browser/index.html)
- Visually compared all six application and approved mockup pairs at 320 and 1280 px. The captures show the Thai sign-in action, content-sized Home empty panel, labeled draft sections, saved-answer information above RSVP choices, dashboard overview above wrapping tabs, and a labeled cancellation card with a history link. The app pairs date and time fields on desktop and uses a separate restaurant/menu screen. The RSVP and dashboard captures show empty synthetic data where the mockups show saved sample orders and responses. The dashboard app stacks refresh and copy on desktop, and its cancellation badge uses the danger color. Tab focus outlines were visible in the app captures.

- Real LINE, manual assistive technology checks and remote D1 remain D02. D03 owns deployed collection approval. The coverage audit identifies D04 recovery and D05 acceptance evidence that remain open. Proposed KPIs remain unmeasured. [MVP coverage audit](../../customer-requirement/docs/MVP_COVERAGE.md)
- POD 4 policy automation remains unverified on `main`. The implementation PR can collect quality evidence as a draft while the merge decision remains open.
