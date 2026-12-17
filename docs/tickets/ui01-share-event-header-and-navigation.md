# [Story] UI01 — Share the event header and navigation

**Feature ID:** UI01

**Labels:** Pending project label confirmation

**GitHub Issue:** [#72](https://github.com/Capco-Thailand/LINE-appointment/issues/72)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md#88-rsvp-management)

**Risk:** Medium. Shared navigation and refresh affect both RSVP views and can interrupt a pending response.

**State:** Not Started

## Summary and objective

Give the authorized response and dashboard views a common event card and navigation.

## User story or requirement

As an authorized viewer, I can see the event details and move between my response and the attendee list.

## Business or technical context

Use the current session and event access grant or ownership. Keep access checks at the API boundary and show organizer actions only where the current role and lifecycle permit them. Refresh reads the active view without writing a response. [API contract](../../customer-requirement/docs/API.md) · [Approved stack](../../customer-requirement/docs/DECISIONS.md#selected--baseline)

## Acceptance criteria

- [ ] UI01-AC1. Both routes show an event card with title, Thai Bangkok date and time, location and effective status when available. The deadline, description and restaurant remain visible on views that currently provide them.
- [ ] UI01-AC2. `คำตอบของคุณ` and `ใครไปบ้าง` identify the active view. Invitation redirects, direct links, browser Back, Home and Past destinations, and permitted organizer actions continue to work. Inaccessible events show the existing generic state without exposing event details.
- [ ] UI01-AC3. The named refresh action reloads the active view, announces loading or failure in Thai and preserves unsaved response input. Sign-out uses the existing session flow. An expired session follows the existing reauthentication flow.
- [ ] UI01-AC4. When approved privacy copy is available, the keyboard-operable `ข้อมูลส่วนบุคคล` disclosure presents it. Review the proposed มาจอย name, mascot, IBM Plex Sans Thai and green palette before adopting them.
- [ ] UI01-AC5. At 320 px, 320 px with 200% text, and desktop, the card and navigation wrap without horizontal overflow. Active views have a programmatic indicator. Action targets are at least 44 px, with labels and visible keyboard focus.

## Scope and out of scope

- **In scope.** Shared event card, navigation, active-view refresh, existing sign-out and approved privacy disclosure.
- **Out of scope.** App-wide rebranding, changes to session or event access rules, and authorship or approval of the privacy notice.

## Dependencies

[A02 sessions](a02-secure-authenticated-sessions.md) · [A03 event access](a03-enforce-event-access.md) · [D03 privacy copy approval](d03-approve-security-privacy-and-operations.md) for the disclosure content.

## Related subtasks

None planned.

## Accepted decisions and readiness

The requester approved the backlog and four mockups as visual references on 2026-12-17, then approved the UI01 UX handoff. The requirements and handoff merged in [PR #71](https://github.com/Capco-Thailand/LINE-appointment/pull/71). Retain the current theme and brand, preserve unsaved edits in memory when switching between the same event’s views, and place the privacy disclosure below the content once D03 approves copy. [UI01 design](../../design/DESIGN.md#ui01-event-header-and-navigation) · [UI01 experience](../../design/EXPERIENCE.md#ui01-shared-event-header)

The requester authorized the UI01 ticket/UX PR to proceed with the POD 4 startup failure unresolved. [Policy run](https://github.com/Capco-Thailand/LINE-appointment/actions/runs/49459588655)

## UX handoff references

[UI01 visual design](../../design/DESIGN.md#ui01-event-header-and-navigation) · [UI01 experience and edge states](../../design/EXPERIENCE.md#ui01-shared-event-header) · [Project theme](../UX_THEME_FOUNDATION.md) · [Response preview](../../design/page/rsvp-event.html#response) · [Attendance preview](../../design/page/rsvp-event.html#attendees)

Supplied response [HTML](<../new-ui-desin/RSVP · ยังไม่ได้ตอบ/RSVP · ยังไม่ได้ตอบ.html>) and [PNG](<../new-ui-desin/RSVP · ยังไม่ได้ตอบ/RSVP · ยังไม่ได้ตอบ.png>). Supplied attendee [HTML](<../new-ui-desin/RSVP · ใครไปบ้าง/RSVP · ใครไปบ้าง.html>) and [PNG](<../new-ui-desin/RSVP · ใครไปบ้าง/RSVP · ใครไปบ้าง.png>).

## Definition of Done

- [ ] Criteria verified in the browser, including access, session, navigation, refresh and accessibility, with paired desktop and mobile screenshots in the implementation evidence.
- [ ] Reviewed UX handoff, applicable tests and CI results linked.
- [ ] Documentation, related Issue and PR links, and handover updated. Blocking dependencies resolved.
