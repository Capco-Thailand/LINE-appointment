---
title: 'UI05 Match the four RSVP screens to the supplied new design'
type: feature
ticket: ''
created: '2026-12-17'
status: built
baseline_revision: '3ec7a87a0d273c5b28e3b688c472158ec43b4323'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/index.html
  - customer-requirement/docs/TDD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
---

**Ticket:** docs/tickets/ui05-match-rsvp-screens-to-new-design.md

**GitHub Issue:** [#88](https://github.com/Capco-Thailand/LINE-appointment/issues/88)

**UX handoff:** [PR #87](https://github.com/Capco-Thailand/LINE-appointment/pull/87)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The four live RSVP states retain the former appearance after UI01–UI04 delivered their interactions.

**Approach:** Apply the approved มาจอย identity, Thai typography, palette, icons and control styling to the signed-in RSVP and attendee views. Compare the live app, approved mockups and supplied artwork using equivalent synthetic data.

## Boundaries & Constraints

**Always:** Preserve deep links, route history, session and access rules, keyboard and screen reader behavior, existing RSVP and payment mutations, draft retention, response detail permissions and dashboard actions.

**Never:** Expand the rebrand to nearby routes, change server or API behavior, infer organizer status from a name, or introduce privacy disclosure copy ahead of D03.

## I/O & Edge-Case Matrix

| ID | Scenario | State | Expected output | Recovery |
| --- | --- | --- | --- | --- |
| UI05-AC1 | Shared event views | Authenticated RSVP or attendee route | Original mascot and มาจอย name, IBM Plex Sans Thai, pale header, same event facts and green current-tab underline | Loading, errors and terminal history keep existing navigation and feedback. Home, sign-in and organizer tools retain Gathering. |
| UI05-AC2 | Response editor | Unanswered, Going, Maybe, Not Going | Three labeled choices and a full-width save. Going displays eligible steppers and notes, with an inset summary. An unanswered, food-enabled view can show an empty summary. | Pending and invalid input feedback remain visible, with established retry and draft behavior. |
| UI05-AC3 | Saved response | New save, existing save or terminal history | Success banner after confirmation, attendance and headcount, aligned food amounts, timestamps, available edit and payment controls | Preserve the current read-only and eligible payment states. |
| UI05-AC4 | Attendees | Empty, response rows or paged results | Whole-event totals, highlighted people total, round filters, avatar or initials, permitted details and existing summaries | Keep empty, retry and paging behavior and protect private notes. |

</frozen-after-approval>

## Code Map

- `src/client/main.tsx`, `src/client/access-gate.tsx` — scope the signed-in shell to the two matched RSVP routes. Keep the existing session bootstrap, redirect order, and draft route.
- `src/client/event-header.tsx` — reuse event facts, refresh announcement, current route navigation and heading focus.
- `src/client/event-rsvp.tsx`, `event-rsvp-food.tsx`, `rsvp-quantity.tsx` — keep response state handling. Update the presentation for choices, quantities, notes, totals, saved details and payment.
- `src/client/event-dashboard.tsx`, `src/client/styles.css` — style current dashboard sections and rows. Scope CSS alongside the client styles and use Vite asset URLs pointing to `design/assets/ui05/`.
- `tests/support/browser-auth.ts`, `tests/browser/ui0[1-4]-*.spec.ts` — use the existing LINE test harness, disposable D1 and browser evidence pattern.

## Tasks & Acceptance

- [x] **UI05-AC1.** Add `UI05 uses the approved RSVP identity` in `tests/browser/ui05-rsvp-fidelity.spec.ts`. Run `npm run test:routing -- --grep 'UI05 uses the approved RSVP identity'`. Expect Red because the event banner says Gathering. Confirm the name, mascot, computed font, tab underline and keyboard focus on both routes, and the Gathering banner on home and signed-out routes. Update UI01's two superseded appearance assertions.
- [x] **UI05-AC2–AC4.** Add `UI05 renders the reviewed RSVP states` in the same spec. Run `npm run test:routing -- --grep 'UI05 renders the reviewed RSVP states'`. Expect Red on a missing approved empty summary or visual treatment. Seed matching D1 data, select the reference order, save it, and verify attendees and the additional filter. Verify accessible controls and known amounts via the public UI. Reuse UI02–UI04 regressions for loading, save conflicts, paging, payments and note permissions.
- [x] **UI05-AC5.** Attach original PNGs, approved previews and current app captures. Compare the four states at 320 and 1280 px, and verify focus, wrapping, overflow and 44 px actions at 320 px with 200% text. Record approved differences and attach browser evidence to the PR.

## Implementation Notes

- The requester approved the implementation plan on 17 December 2026. Work in the isolated checkout `/tmp/line-ui05-ticket-sMJHLD` on `feat/ui05-rsvp-visual-fidelity`. Dependencies are installed. Chromium and the disposable Worker may require running checks outside the macOS sandbox. Keep local evidence out of git.

## Plan Change Log

## Review Triage Log

Two medium findings and one low finding.

| Finding | Verdict and route | Checked evidence |
| --- | --- | --- |
| Keyboard focus clipped on the response heading | Medium, patch | The route effect focuses the response heading, whose visually hidden styling clips its outline. Preserve the existing heading as a keyboard-only overlay on the current tab. The initial in-flow fix shifted controls during clicks and failed six regressions. The overlay leaves layout and hit targets in place. |
| RSVP identity reaches organizer draft pages | Medium, patch | The generic route initially uses RSVP styling before status is known. The owner can open the draft dashboard from the draft overview, and the dashboard read allows ownership. Use the existing verified non-draft result to activate styling in both routes. |
| Visual evidence prepared for publication | Low, patch | The report has application and prototype images at both widths, the phone exports, and enlarged-text comparisons. Record the manual comparison and link the complete GitHub artifact after CI uploads it. |

## Design Notes

The reference fixture uses Central World, 9 December 2569 at 14:20, zero additional guests while editing, rice and krapao at one each with notes and ฿135.00, and dashboard totals of 2 accounts, 1 guest and 3 people before the test recipient submits.

## Verification

- `npm run check` — lint, strict typechecking, Node tests and client build.
- `npm run test:routing -- --grep UI05` — visual states and scoped branding through the Worker and D1.
- `npm run test:routing` — full browser regressions, with `playwright-report/` and comparison attachments.


## Acceptance evidence

- **UI05-AC1** — `UI05 uses the approved RSVP identity` failed before the theme change because the signed-in banner still showed Gathering. It passed through the disposable Worker and D1 with the mascot, IBM Plex Sans Thai, current-tab underline and keyboard focus on both RSVP routes. It also checked Gathering on signed-out, home, create and draft overview pages. UI01 passed the refreshed assertions, event facts, Back, draft retention, refresh and access recovery checks.
- **UI05-AC2–AC4** — `UI05 renders the reviewed RSVP states` failed before the form change because the unanswered food summary was missing. It passed with zero extra guests and one item at each of ฿60.00 and ฿75.00, then verified the saved ฿135.00 total, timestamps, edit and eligible payment controls. The attendee fixture showed 2 accounts, 1 guest and 3 people before submission. The Maybe filter preserved those whole-event totals and showed its empty state. The dashboard exposed the permitted order detail and omitted the other participant's note. UI02–UI04 cover save conflicts, paging and payment eligibility.
- **UI05-AC5** — The Chromium 159.0.8154.6 Playwright report pairs the supplied PNGs and approved previews with application captures of all four states at 320 px, 1280 px and 320 px with 200% text. The browser checked viewport and form overflow, visible keyboard focus and action targets of at least 44 px. The first full run caught an internal stepper overflow with a long dish label. The focused UI02 and UI05 rerun passed after the stepper width covered three 44 px controls and both gaps.

The approved previews and live flows use three attendance choices and show guest and food inputs after choosing ไป. The unanswered card shows the empty order message. Live captures include applicable capacity, saved timestamps, payment, permitted attendee details, dashboard actions and return links. The supplied organizer badge and privacy footer remain deferred under the accepted access and D03 decisions. The supplied artwork contains phone-width exports, so the desktop comparison uses the approved responsive previews.

The 320 px and desktop application captures were reviewed against the approved previews. Reviewed differences include the application date format, response capacity text, recorded timestamps, payment controls and authorized dashboard actions.

Final local verification on 17 December 2026 used baseline `3ec7a87a0d273c5b28e3b688c472158ec43b4323` with the UI05 changes. `npm run check` passed lint, typechecking, 96 Node tests and the client build. `npm run test:routing` passed all 97 browser tests. The complete HTML report contains 32 UI05 image attachments. The implementation PR will link the equivalent GitHub Actions artifact after CI. Staging verification applies after deployment.
