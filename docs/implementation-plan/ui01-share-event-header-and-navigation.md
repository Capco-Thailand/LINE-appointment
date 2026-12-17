---
title: 'UI01 Share the event header and navigation'
type: feature
ticket: UI01
created: '2026-12-17'
status: built
baseline_revision: 38eafd9b911a289b29021e27f0d10a6b90835b91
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
  - design/page/rsvp-event.html
  - customer-requirement/docs/API.md
---

**Ticket:** docs/tickets/ui01-share-event-header-and-navigation.md

**Issue:** [#72](https://github.com/Capco-Thailand/LINE-appointment/issues/72)

<frozen-after-approval reason="Accepted product intent">

## Intent

**Traces:** UI01-AC1–UI01-AC5, PRD §§8.8, 10.1, 16.5–16.6.

**Problem.** The authorized response and attendee screens present event facts and navigation differently. The response view also loses draft fields when it unmounts during navigation.

**Approach.** Share the event card and route links, preserve same-event draft fields in memory, and reuse the active view’s authorized read and recovery behavior.

## Boundaries & Constraints

**Always.** Keep the existing server access, lifecycle, session, RSVP, payment and summary contracts. Preserve the latest authorized facts on a recoverable error. An expired or denied request follows the existing access flow. Keep Gathering branding and use the current Thai theme.

**Out of scope.** Changes to the RSVP form design (UI02), saved response redesign (UI03), attendee filters (UI04), or authorization and API policy. The disclosure goes below event content once D03 supplies approved privacy copy.

## I/O & Edge-Case Matrix

| Criterion | Scenario | Expected result |
| --- | --- | --- |
| UI01-AC1 | Authorized RSVP or dashboard with event facts | The shared card renders title, Bangkok time, location and effective status. Keep deadline, description and restaurant on the views that receive them. |
| UI01-AC2 | Invitation, direct route, route switch or Back | Canonical paths, active-view indication, keyboard focus, Home/Past and authorized organizer actions remain usable. A denied read shows generic recovery without event facts. |
| UI01-AC3 | Refresh, failed read, expired session or sign-out | The active view makes a read only and announces progress in Thai. A recoverable failure retains the last facts and draft fields. Same-event route switches retain the draft without persisting it. A delayed save completion preserves newer edits. |
| UI01-AC4 | Current build or approved D03 notice | Keep the current brand. Show the keyboard-operable disclosure below the event content when approved copy is available. D03 remains the source of that copy. |
| UI01-AC5 | Keyboard, 320 px, 320 px with 200% text, or desktop | The card and links wrap, controls have visible focus and at least 44 px targets, and the active view has a programmatic marker. |

</frozen-after-approval>

## Code Map

- `src/client/main.tsx`, `event-access.tsx`, `event-rsvp.tsx`, `event-dashboard.tsx` and `styles.css` own the relevant routes, reads, draft edits and styles. Keep the existing dashboard pagination and RSVP and payment recovery actions. Extract shared card and route navigation for the two event views.
- Keep RSVP and food edits in the shared route lifetime keyed to the event within the signed-in app. Keep snapshots, confirmations, payment edits and feedback local to each view. Guard draft clearing on delayed saves against newer edits. Reuse `formatEventTime` and the existing lifecycle labels. Existing response and dashboard reads already return their permitted event facts.
- `tests/support/browser-auth.ts` and `tests/support/browser-events.ts` provide authorized fixtures, request observation, expiring sessions and controlled read failures.

## Tasks & Acceptance

**Execution**

- [x] **UI01-AC1, AC2 and AC5.** Add `UI01 shares event facts and navigation` in `tests/browser/ui01-event-navigation.spec.ts`. Run `npm run test:routing -- --grep "UI01 shares event facts and navigation"`. Expect Red on the absent shared card or active attendee link. Add the shared UI, then verify facts, invitations, direct paths, Back, permitted actions, keyboard focus, enlarged text and responsive sizing. Attach the application and reviewed mockup captures at 320 px and 1280 px.
- [x] **UI01-AC3.** Add `UI01 refresh and route switches retain the response draft` in the same spec. Run `npm run test:routing -- --grep "UI01 refresh and route switches retain the response draft"`. Expect Red on the absent header refresh or lost draft after a switch. Verify failed reads and retry on both routes, draft retention, a delayed save racing with a newer edit, no refresh write, and existing expiry and logout recovery.
- [x] **UI01-AC2 and AC4.** Extend focused coverage for the generic denied state and current Gathering identity. Verify that D03 has supplied approved copy before adding the disclosure. Update existing browser selectors for the renamed attendee link and allow a read-only refresh in terminal views. Preserve the assertions against RSVP and payment mutations there.

**Acceptance**

- Each ticket criterion has a mapped browser scenario or manual comparison. Existing access and session scenarios cover invitation, unauthorized, organizer, Home/Past and reauthentication behavior.
- Browser evidence includes synthetic fixtures, attached desktop and mobile captures and a record of uncovered behavior. The approved privacy disclosure remains conditional on D03.

## Implementation Notes

- The requester approved this plan on 2026-12-17. Implement in the isolated checkout at `/tmp/line-ui01-ticket-YxCA7e` on `feature/ui01-event-navigation`. For command tools, set that checkout as the working directory. The source repository has unrelated draft docs and design files.
- The isolated checkout has the pinned Foundation submodule and uses the existing dependency tree. Local Chromium and the disposable Worker may require execution outside the macOS sandbox. Use only synthetic fixtures and the project's Playwright server.

## Plan Change Log

## Review Triage Log

Quick review findings were verified against the client, route matcher and browser fixtures.

| Finding | Verdict and evidence | Resolution |
| --- | --- | --- |
| Save response arrives after both view switches | Medium. The new response view could read the old RSVP before commit and miss reconciliation from the unmounted view. | Reconcile the acknowledged save in the mounted response view. Exercise pre-commit delay and preserve newer draft fields. |
| Older RSVP read masks an organizer location change | Medium. The canonical endpoint returned a newer location, including null, but the response view preferred the older location. | Use the canonical location when newer and keep the effective location of a matching response, including a URL-only location. Cover failed rereads and reopening. |
| Trailing slash hides the selected view marker | Low. The signed-in router can match either view with a trailing slash, while exact link matching omitted its active state. | Identify the current link from the rendered view and preserve the existing sign-in return path rules. |
| Initial dashboard retry drops the route back to RSVP | Medium. The dashboard gated its navigation behind the first successful read. | Keep the response route accessible during retry and remove the event view on denial. |
| Browser evidence location is missing from the plan | Low. The archive existed locally and the plan lacked a link a reviewer could follow. | Link the archived report in the implementation handover and the published CI run in the PR. |

## Design Notes

Consolidate the event card and view navigation. Keep the response and dashboard read flows separate because their data, retry and pagination behavior differ.

## Verification

- `npm run check`
- `npm run test:routing`
- Review `playwright-report/` against the approved UI01 handoff and link the criterion results from the implementation PR.

Both browser scenarios reproduced the expected gaps before implementation. The shared-card scenario failed on missing structured event facts. The draft scenario failed when a selected RSVP became unchecked after browser Back. Both scenarios passed after the feature landed.

| Criterion | Evidence |
| --- | --- |
| UI01-AC1 | The shared card scenario verified Bangkok date and time, title, status, location, deadline, description and restaurant at each applicable route and role. |
| UI01-AC2 | The shared card scenario and access and lifecycle suites verified invitation, direct links, Back, Home/Past, organizer controls and generic denied access. |
| UI01-AC3 | The draft scenario verified read-only refresh, Thai retry, same-event draft edits, delayed save reconciliation, and access loss or session expiry. |
| UI01-AC4 | The shared card scenario verified the approved Gathering brand. D03 approval of privacy copy is pending. |
| UI01-AC5 | The shared card scenario verified current-view indication, keyboard focus, hover, 44 px targets and no horizontal overflow at 320 px, 320 px with 200% text, and 1280 px. Paired application and preview screenshots are attached to the browser report. |

The final local run passed lint, type checking, the production build, 96 Node tests and 77 Chromium tests. The complete local Playwright HTML report and paired screenshots are archived. The implementation PR links the CI run and its report for the published revision.
