---
title: 'UI04 Improve attendee totals, filters and rows'
type: feature
ticket: UI04
created: '2026-12-17'
status: built
baseline_revision: fdee75267e14d14db002e1b8c1335feb486b0bbe
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context:
  - docs/tickets/ui04-improve-attendee-list-and-filters.md
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - docs/UX_THEME_FOUNDATION.md
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/rsvp-attendees.html
  - customer-requirement/docs/API.md
---

**Ticket:** docs/tickets/ui04-improve-attendee-list-and-filters.md

**Issue:** [#84](https://github.com/Capco-Thailand/LINE-appointment/issues/84)

<frozen-after-approval reason="Accepted UI04 intent">

## Intent

**Traces:** UI04-AC1–UI04-AC5, FR-018, FR-019, FR-023, FR-025, AC-018, AC-036 and AC-039.

**Problem.** The dashboard lists one page of responses and combines account and people counts in text. Participants need clear totals and status filters that reach later pages.

**Approach.** Apply the approved attendee design to the existing dashboard aggregates and authorized cursor pages.

## Boundaries & Constraints

**Always.** Preserve UI01 navigation, dashboard authorization, browser session recovery, private note visibility, food and payment sections, copy actions, and terminal history. Treat server count and cursor fields as authoritative. Keep attendee filtering scoped to the participant list.

**Scope.** The existing dashboard read supports the design. Authorization, calculation and API changes are outside this ticket. The organizer badge awaits a trusted per-row field.

## I/O & Edge-Case Matrix

| ID | State or action | Expected result |
| --- | --- | --- |
| UI04-AC1 | Two GOING responses with headcounts one and two, plus other statuses | Show 2 going accounts, 1 additional guest and 3 people. Other statuses contribute zero. Preserve exact totals beyond the safe integer range. |
| UI04-AC2 | Filter, page, refresh, failure | Label All, Going, Maybe and Not Going with whole-event counts. Start a filter at page one and advance past nonmatching pages. Previous reaches the earlier matching page. Show Thai empty feedback for zero matches. Pending or failed reads retain the last available results for the same filter. Retry the failed request, and refresh from page one with the chosen filter. Discard abandoned responses. |
| UI04-AC3 | Attendee row | Show name, photo or initials, status and GOING additional guests including zero. Make times and allowed orders reachable. The UI and API expose private notes only to the permitted owner or organizer. |
| UI04-AC4 | Authorized viewer before RSVP, unavailable event, or terminal history | Open the attendee list independently of RSVP. For unauthorized access show the generic unavailable state. Preserve eligible food, payment and copy sections and read-only terminal history. |
| UI04-AC5 | Keyboard, 320 and 1280 px, 200% text at 320 px | Wrap totals, filters and long Thai names without horizontal overflow. Keep 44 px targets, visible focus, programmatic filter selection and loading and result announcements. |

</frozen-after-approval>

## Code Map

- `src/client/event-dashboard.tsx` owns authorized reads, pagination, tabs, copy, and participant and payment rows. Reuse its abort, unavailability and section-focus handling. Keep payment pagination unfiltered. Preserve header refresh feedback and place filter and page feedback beside the list.
- `src/shared/event-dashboard.ts` defines the whole-event `summary` and unfiltered `participants.nextCursor`. `src/server/event-dashboard.ts` already applies privacy and returns totals with each page. Format the headcount difference with BigInt.
- Use `src/client/styles.css` and shared header actions. Reuse the current photo policy with initials when a photo is absent or fails. Use a labeled details control for the response time and permitted orders.

## Tasks & Acceptance

- [x] UI04-AC1, AC3, AC5. Add `UI04 attendee totals and keyboard rows` in `tests/browser/ui04-attendees.spec.ts`. Run `npm run test:routing -- --grep 'UI04 attendee totals and keyboard rows'`. Expect Red on missing labeled 2/1/3 totals. Verify inclusive and additional counts, exact large totals, photo and initials, detail access, filter focus, and 320, 1280 and 320 px at 200% text. Attach paired app and approved preview captures.
- [x] UI04-AC2. Add `UI04 filters reach later pages and recover` in the same spec. Run `npm run test:routing -- --grep 'UI04 filters reach later pages and recover'`. Expect Red on absent filters. Use real Worker pages with a sparse later match and whole-event counts. Verify all filters, forward and previous matches, zero results, stale request cancellation, same-filter rows on failure, exact-cursor retry, and refresh after a real fixture change.
- [x] UI04-AC3, AC4. Add `UI04 preserves access and summaries while filtering`. Run `npm run test:routing -- --grep 'UI04 preserves access and summaries while filtering'`. Expect Red on absent filtered details. Use granted and ungranted viewers, owner and organizer fixtures, terminal history, and an API response assertion for hidden notes. Verify existing clipboard and summary behavior and independent payment paging.

## Implementation Notes

- The requester approved this plan on 2026-12-17. Implement in the isolated checkout `/tmp/line-ui04-ticket-6dZptO` on `feature/ui04-attendee-filters`. Run from that checkout. Use the project dependencies from the main workspace via a locally ignored symlink if needed. Chromium and the disposable Worker may need to run outside the macOS sandbox, as in UI03. Keep local evidence outside the repository.

## Plan Change Log

## Review Triage Log

| Finding | Verdict and route | Evidence |
| --- | --- | --- |
| Previous could redisplay the current matching page | Medium, patch | When an earlier visited page loses its match, the forward scan would reach the current page again. Follow earlier visited cursors on Previous. |
| Cached rows could contradict newer totals on a section switch | Medium, patch | Attendee and payment reads update the shared overview. Revalidate the other section’s cached page on return, for both RSVP status and payment changes. |


## Design Notes

Keep cursor history for matching pages, avoid loading all rows upfront, and keep the previously shown page if Next reaches the final cursor without another match. Retry the specific failed cursor. Clear visible data on session or access loss and drop unavailable food and payment details when the server disables a section. Retain existing tests for access, dashboard counts, copy, payment, UI01 and terminal history. Adapt their entry points and labels to the accepted interaction.

## Verification

- `npm run check`
- `npm run test:routing -- --grep UI04`
- `npm run test:routing`
- Record Red and Green evidence by criterion. Attach app and approved preview screenshots and link the complete Playwright report from the implementation PR.


### Browser evidence

Chromium 159.0.8154.6 ran on 2026-12-17 against the built preview and the application API with synthetic D1 fixtures. The implementation is based on `fdee75267e14d14db002e1b8c1335feb486b0bbe`. The Playwright report includes captures from each UI04 scenario.

| Criterion | Browser and API result |
| --- | --- |
| UI04-AC1 | `UI04 attendee totals and keyboard rows` verified 2 going accounts, 1 additional guest and 3 people, and reproduced an exact headcount above the safe integer range through the dashboard API. |
| UI04-AC2 | `UI04 filters reach later pages and recover` used 82 real responses across five Worker cursor pages. It verified all four whole-event counts, a first and next matching page after gaps, previous matching page, trailing exhaustion, zero results, request cancellation, retained rows, exact-cursor retries for paging and refresh failures, and refresh after a fixture change. |
| UI04-AC3 | `UI04 attendee totals and keyboard rows` verified a photo, initials, a failed photo fallback, additional guests including zero, and keyboard access to the response time. `UI04 preserves access and summaries while filtering` verified visible orders, owner and organizer notes, and the absence of restricted API note fields for other viewers. |
| UI04-AC4 | `UI04 preserves access and summaries while filtering` verified access before RSVP, the generic denial, read-only completed history, food and payment summaries, independent payment paging, and copy actions with whole-event totals. Existing P03 and P04 tests verify section disabling and clipboard fallback. |
| UI04-AC5 | `UI04 attendee totals and keyboard rows` verified visible keyboard focus, programmatic selection, 44 px targets and horizontal fit at 320 px, 1280 px and 320 px with 200% text. Paired application and preview captures show the totals stacking and the selected filter and long Thai name wrapping at the enlarged setting. |

### Red and Green

- `npm run test:routing -- --grep 'UI04 attendee totals and keyboard rows'` failed on the missing labeled 2/1/3 totals before implementation and passed after the change.
- `npm run test:routing -- --grep 'UI04 filters reach later pages and recover'` failed on the missing status filters before implementation and passed after the change.
- `npm run test:routing -- --grep 'UI04 preserves access and summaries while filtering'` failed on the missing attendee details control before implementation and passed after the change.

- `npm run check` passed lint, strict type checking, all 96 Node tests and the production build.
- `npm run test:routing -- --grep UI04` passed all five UI04 scenarios.
- `npm run test:routing` passed all 95 Chromium scenarios. The complete HTML report archive passed its integrity check.

Gathering quality uploads the full Playwright HTML report with the paired captures. The implementation PR will link to that archive after CI.

### Review regression evidence

- `UI04 Previous skips visited pages that lose their matches` failed before the fix when an earlier match disappeared and the cursor read advanced back to the current page. It passed with backward search and with Previous disabled when no earlier matches remain.
- `UI04 revalidates visible rows when another section updates the overview` failed before the fix on a stale cached payment row. It passed with independent cursor revalidation, recoverable failures, zero-count row clearing and generic access recovery.

### Visual comparison

The app and reviewed preview put whole-event totals above the filter controls and show the attendee name, status and expandable details in the same order. Their synthetic counts differ. The live app retains separate event, overview and detail cards. Totals reflow at 200% text and the long Thai name wraps within the row.
