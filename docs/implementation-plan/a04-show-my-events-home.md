---
title: Show My Events for signed-in users
type: feature
ticket: a04-show-my-events-home
created: '2026-12-09'
status: draft
baseline_revision: 7b3774ef8ecabdf92474fff7320ee2a2f25ac6ca
route: full
route_source: manual
risk: medium
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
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

Start after A03 merges. Refresh the baseline and Code Map against its final authorization and routing helpers. The requirements and UX are already on `main` via PR #16.

## Tasks & Acceptance

1. Add `A04 My Events filters each view and limits card fields` to a disposable D1 integration suite. Red is an absent list endpoint, unauthorized data, an invitation-only event in Joined, or a missing eligible event. Implement the `GET /api/events` view filters and the card projection, then recheck identity isolation, visibility, summed attendance, paging behavior, and the viewer's own RSVP and payment state.
2. Add `A04 My Events shows Thai views and the create action` to the existing Chromium suite. Red is a missing home view, incorrect grouping, missing creation action, or broken event navigation. Build the reviewed Thai home with the eligible cards, empty and load failure states, and keyboard-accessible navigation. Verify the canonical event link and the create entry point for a participant.
3. Add evidence for desktop and narrow phone sizes against the accepted prototype. Run `npm run check` and `npm run test:routing` and record the results in the plan.
