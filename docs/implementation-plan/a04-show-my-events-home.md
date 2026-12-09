---
title: Show My Events for signed-in users
type: feature
ticket: a04-show-my-events-home
created: '2026-12-09'
status: built
baseline_revision: 70d0ba867c9476701d539d9e4a42f5fc29e0d69c
route: full
route_source: manual
review: quick
review_source: pinned
lenses_ran:
  - quick
risk: medium
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/ENGINEERING_GUARDRAILS.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/API.md
  - customer-requirement/docs/DATABASE.md
  - customer-requirement/docs/UX_UI.md
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/home.html
---

**Ticket:** docs/tickets/a04-show-my-events-home.md

## Intent

Show the signed-in viewer's events on the reviewed Thai home screen. Created uses ownership. Joined requires the viewer's own RSVP. Past includes accessible completed and cancelled events from that viewer's history. Every authenticated viewer sees the create action.

## Boundaries

Derive the viewer from A02 and reuse A03's access rules for list visibility and canonical event links. Return card fields only, including the GOING attendance total and the viewer's own relevant RSVP or payment state. Align the create action with O01 and leave detailed terminal history to P04. Use the accepted Thai design and local date/time format.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Organizer views Created | Their events include owned drafts. Events owned by someone else are absent. |
| Viewer views Joined | Events with their own RSVP are included. Invitation access by itself leaves Joined empty for that event. |
| Viewer views Past | Accessible completed and cancelled events appear. An unrelated terminal event stays private. |
| Viewer opens an event card | The card uses the A03 canonical path, shows the available summary and attendance count, and exposes only the viewer's relevant RSVP or payment data. |
| Authenticated participant visits Home | The create action is visible. Empty, loading, and retry states use the reviewed Thai text. |

## Readiness

A03 merged as `6ee42845d5380f50a19c2d6b48b5171285e759e2` and is included in the baseline. The requirements and UX merged in PR #16. This medium-risk implementation can proceed.

## Code Map

- [A03 event routes](../../src/server/events.ts) own the D1 event-access predicate and effective status. Reuse both in the collection handler and keep existing individual and invitation routes compatible.
- [Schema](../../src/server/db/schema.ts) provides event, grant and RSVP rows. Join only the authenticated actor's RSVP, count GOING guests across the selected event, and project only home-card fields.
- [SPA routes](../../src/client/main.tsx) and [access gate](../../src/client/access-gate.tsx) own authenticated navigation and session refresh. Replace the home heading at `/` with My Events. Keep unrelated fallback and canonical routes compatible.
- [Home prototype](../../design/page/home.html) provides Thai labels and card states. The create CTA lands on authenticated `/events/new`; show an honest Thai entry screen with a back link pending O01's form. Keep logic for safe post-login return internal.

## Tasks & Acceptance

1. Add `A04 My Events filters each view and limits card fields` to a disposable D1 integration suite. Red is an absent list endpoint, unauthorized data, an invitation-only event in Joined, or a missing eligible event. Implement the `GET /api/events` view filters and the card projection, then recheck identity isolation, visibility, summed attendance, paging behavior, and the viewer's own RSVP and payment state.
2. Add `A04 My Events shows Thai views and the create action` to the existing Chromium suite. Red is a missing home view, incorrect grouping, missing creation action, or broken event navigation. Build the reviewed Thai home with the eligible cards, empty and load failure states, and keyboard-accessible navigation. Verify the canonical event link and the create entry point for a participant.
3. Add evidence for desktop and narrow phone sizes against the accepted prototype. Run `npm run check` and `npm run test:routing` and record the results in the plan.

## Implementation Notes

- Local checks reused installed dependencies after verifying the A02 and A04 lockfile hashes matched.
- Use view=created/joined/past, a bounded limit, and deterministic cursor ordering. Created includes owned events of every status. Joined requires that viewer's stored RSVP and A03 access. Past includes A03-accessible terminal events, including owners and recipients with a recorded grant. The views can overlap.
- Reuse the controlled LINE and disposable D1 tests. Assert the missing behavior before implementation, including anonymous rejection, another user's RSVP privacy, invitation-only active access exclusion from Joined, terminal access and invalid query handling. Test real browser routing and Thai states, including the placeholder create entry point. Update the API and progress docs in scope. Leave the accepted ticket unchanged.

## Local verification — 2026-12-09

Verification used synthetic records, controlled LINE sign-in, and disposable D1 on the local changes over `70d0ba8`.

- **Collection and access.** `A04 My Events filters each view and limits card fields` first returned 404 where the anonymous request should have returned 401. After implementation, all five [A03/A04 D1 integration tests](../../tests/event-access.test.mjs) passed. They checked the session identity, owned drafts, RSVP-only Joined, invitation-only and inaccessible event exclusions, and accessible terminal history. They also verified the card field allowlist, an attendance total of five, the viewer's own RSVP and payment state, validation, and paging through tied and undated results.
- **Home and navigation.** `A04 My Events shows Thai views and the create action` first failed on the missing Thai Home heading. The [browser scenarios](../../tests/browser/my-events.spec.ts) exercise Thai cards, empty, loading and retry states, keyboard navigation, and canonical links. They verify that the in-app Home link returns to the originating view after canonical reload and that a viewer confirmed as a participant can open the create entry. The selected Home view survives reload and external LINE sign-in.
- **Keyboard focus.** Before the review fix, `npm run test:routing -- --grep 'A04 My Events'` reproduced both controls disappearing while their requests were pending. The updated Chromium tests keep focus on Load More and Retry while loading, then verify focus on a newly loaded card link or the empty-state heading. The Load More test covers the last page, where the button disappears.
- **Visual comparison.** The Chromium report pairs app and approved prototype screenshots at 1280 and 320 px. Both use the reviewed Thai typography, green primary action, date and summary layout, and wrapping event cards. The app highlights the active view, uses the real sign-out control and omits the prototype controls for switching directly to sample states. Browser assertions cover no horizontal overflow and 44 px action targets.
- **Dependencies.** O01 owns the create form and draft save. P04 owns detailed terminal history. A04 opens the authenticated create entry and canonical read-only event routes.

The initial `npm run check` passed lint, strict typecheck, 33 Node tests and the production build. After the review changes, `npm run lint`, `npm run typecheck` and `node --test tests/event-access.test.mjs` passed, including all five A03 and A04 D1 scenarios.

`npm run test:routing` passed 31/31 in Chromium 159.0.8154.6 in 1.6 minutes on the review follow-up. The [local HTML report](../../playwright-report/index.html) includes paired app and prototype captures for Created, Joined, Past, empty, loading and retry states. The full report was archived as `gathering-a04-browser-report-20261209.zip` with 64 screenshot files. Archive SHA-256 is `23C3E27EE7D33BCF3D7C527072741F9B920F9A62A3E12913B001E73CED453494`.

The card list defaults to Created, serves 20 cards per page, and sorts by date descending with undated cards last. Draft cards use the Thai open-event label because they lead to the canonical event read. The production bundle scan found none of the selected test fixture markers.

### D1 query plans

PRD §14.7 verification captured the SQL and bound parameters from authenticated `GET /api/events` requests on migrated disposable D1. The [integration test](../../tests/event-access.test.mjs) runs `EXPLAIN QUERY PLAN` against those three first-page statements.

| View | Event lookup | Sort |
| --- | --- | --- |
| Created | `SEARCH events USING INDEX events_organizer_datetime_idx (organizer_id=?)` | Temporary B-tree for the last ORDER BY term |
| Joined | `SCAN events` | Temporary B-tree for ORDER BY |
| Past | `SCAN events` | Temporary B-tree for ORDER BY |

All three plans used the covering `sqlite_autoindex_event_access_1` for grant checks, the `event_responses_event_user_unique` index for the viewer's RSVP join, and `event_responses_event_rsvp_idx` for GOING totals. These observations come from the disposable fixture. Workload and scale measurements for Joined and Past remain open.

## Review Triage Log

| Finding | Verdict and resolution |
| --- | --- |
| Keyboard actions lost focus while loading | Medium, fixed. Load More and Retry retain focus while pending and move focus to the first new card or empty-state heading on success. Chromium checks both actions. |
| Canonical event pages had no Home action | Medium, fixed. Successful and retryable event views link to the validated originating Home view. Chromium covers Joined and Past navigation. |
| Create test ran before the participant fixture | Medium, fixed. The browser verifies the active account can open another organizer's event as a participant before opening the create entry. |
| My Events query plans lacked evidence | Medium, fixed. The D1 test explains the actual SQL for all three views and records observed lookups and sorts. |
| Context included workstation-specific paths | Low, fixed. Foundation context entries are repository-relative. |
| Backlog lacked an A04 evidence link | Low, fixed. The tracker links to the A04 verification and records the merged A03 dependency. |
